import { useEffect, useState, useRef } from "react";

export function useScannerWebSocket() {
  const [data, setData] = useState<any[]>([]);
  const [status, setStatus] = useState<"connecting" | "connected" | "disconnected">("connecting");
  const ws = useRef<WebSocket | null>(null);

  useEffect(() => {
    const connect = () => {
      setStatus("connecting");
      ws.current = new WebSocket("ws://localhost:8000/ws/scanner");

      ws.current.onopen = () => setStatus("connected");

      ws.current.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.type === "scanner_update") {
          setData(message.data);
        }
      };

      ws.current.onclose = () => {
        setStatus("disconnected");
        // Reconnect after 3 seconds
        setTimeout(connect, 3000); 
      };
    };

    connect();

    return () => {
      ws.current?.close();
    };
  }, []);

  return { data, status };
}