import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { RedisService } from './redis.service';

const RATE_LIMIT_WINDOW_SECONDS = 60;

export interface RateLimitQuota {
  maxRequests: number;
  windowSeconds: number;
}

/** Redis-backed request limits keyed by an arbitrary string. */
@Injectable()
export class RateLimitService {
  constructor(private readonly redisService: RedisService) {}

  /** One request per minute for `key`. */
  async check(key: string): Promise<void> {
    const acquired = await this.redisService.getClient().set(key, '1', {
      NX: true,
      EX: RATE_LIMIT_WINDOW_SECONDS,
    });

    if (acquired !== 'OK') {
      throw new HttpException(
        'Rate limit exceeded. Please try again in one minute.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /**
   * Up to `maxRequests` per fixed window of `windowSeconds` for `key`. The
   * window starts at the first request, so a burst at its end plus one at
   * the start of the next can reach twice the quota; fine for abuse limits.
   * INCR and EXPIRE go in one transaction (EXPIRE NX only sets a missing
   * TTL), so a dropped connection can never leave a counter without expiry.
   */
  async consume(key: string, quota: RateLimitQuota): Promise<void> {
    const [count] = await this.redisService
      .getClient()
      .multi()
      .incr(key)
      .expire(key, quota.windowSeconds, 'NX')
      .exec();

    if (Number(count) > quota.maxRequests) {
      throw new HttpException(
        'Muitas requisições em pouco tempo. Tente de novo em instantes.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
