import { HttpException, HttpStatus } from '@nestjs/common';
import { RedisService } from './redis.service';
import { RateLimitService } from './rate-limit.service';

describe('RateLimitService', () => {
  let transaction: { incr: jest.Mock; expire: jest.Mock; exec: jest.Mock };
  let redisClient: { set: jest.Mock; multi: jest.Mock };
  let service: RateLimitService;

  beforeEach(() => {
    transaction = {
      incr: jest.fn(),
      expire: jest.fn(),
      exec: jest.fn().mockResolvedValue([1, 1]),
    };
    transaction.incr.mockReturnValue(transaction);
    transaction.expire.mockReturnValue(transaction);
    redisClient = {
      set: jest.fn().mockResolvedValue('OK'),
      multi: jest.fn().mockReturnValue(transaction),
    };
    service = new RateLimitService({
      getClient: () => redisClient,
    } as unknown as RedisService);
  });

  it('acquires a 60-second lock for the provided key', async () => {
    await expect(service.check('rate-limit:key-1')).resolves.toBeUndefined();

    expect(redisClient.set).toHaveBeenCalledWith('rate-limit:key-1', '1', {
      NX: true,
      EX: 60,
    });
  });

  it('returns an English 429 response when the lock already exists', async () => {
    redisClient.set.mockResolvedValue(null);
    let error: unknown;

    try {
      await service.check('rate-limit:key-1');
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(
      HttpStatus.TOO_MANY_REQUESTS,
    );
    expect((error as HttpException).getResponse()).toBe(
      'Rate limit exceeded. Please try again in one minute.',
    );
  });

  describe('consume', () => {
    const quota = { maxRequests: 3, windowSeconds: 60 };

    it('counts and sets the window TTL in one transaction', async () => {
      await expect(service.consume('quota:a', quota)).resolves.toBeUndefined();

      expect(transaction.incr).toHaveBeenCalledWith('quota:a');
      expect(transaction.expire).toHaveBeenCalledWith('quota:a', 60, 'NX');
      expect(transaction.exec).toHaveBeenCalled();
    });

    it('lets requests through up to the quota', async () => {
      transaction.exec.mockResolvedValue([3, 0]);

      await expect(service.consume('quota:a', quota)).resolves.toBeUndefined();
    });

    it('answers 429 once the quota is exceeded', async () => {
      transaction.exec.mockResolvedValue([4, 0]);

      await expect(service.consume('quota:a', quota)).rejects.toMatchObject({
        status: HttpStatus.TOO_MANY_REQUESTS,
      });
    });
  });
});
