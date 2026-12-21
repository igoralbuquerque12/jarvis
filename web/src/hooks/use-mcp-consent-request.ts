import { useEffect, useState } from 'react';
import { getMcpConsentRequest } from '../services/mcp-connections.service';
import type { McpConsentRequest } from '../types/api';

/** The pending authorization behind the `consent_code` of the connect page. */
export function useMcpConsentRequest(consentCode: string) {
  const [request, setRequest] = useState<McpConsentRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    getMcpConsentRequest(consentCode)
      .then((data) => {
        if (active) {
          setRequest(data);
          setError(null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Não foi possível carregar o pedido de autorização.',
          );
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [consentCode]);

  return { request, loading, error };
}
