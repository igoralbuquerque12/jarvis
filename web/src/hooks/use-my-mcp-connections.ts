import { useEffect, useState } from 'react';
import { getMyMcpConnections } from '../services/mcp-connections.service';
import type { McpConnection } from '../types/api';

export function useMyMcpConnections() {
  const [items, setItems] = useState<McpConnection[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    getMyMcpConnections()
      .then((data) => {
        if (active) {
          setItems(data);
          setError(null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Não foi possível carregar os apps conectados.',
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
  }, []);

  return { items, setItems, loading, error };
}
