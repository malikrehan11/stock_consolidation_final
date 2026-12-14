const API_URL = (import.meta as any).env?.VITE_API_BASE_URL || "http://localhost:8000/api/v1";

export const api = {
  login: async (email: string, password: string) => {
    const res = await fetch(`${API_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.detail || "Login failed");
    }
    return res.json();
  },

  register: async (email: string, password: string, fullName: string) => {
    const res = await fetch(`${API_URL}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, full_name: fullName }),
    });
    if (!res.ok) {
      const error = await res.json();
      throw new Error(error.detail || "Registration failed");
    }
    return res.json();
  },

  getMe: async (token: string) => {
    const res = await fetch(`${API_URL}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error("Failed to get user");
    return res.json();
  },

  getTop20: async (token: string, timeframe: string = "5m") => {
    const res = await fetch(`${API_URL}/scanner/top20?timeframe=${encodeURIComponent(timeframe)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error("Failed to fetch scanner data");
    return res.json();
  },

  getCandles: async (token: string, symbol: string, timeframe: string = "5m") => {
    const res = await fetch(
      `${API_URL}/scanner/candles/${symbol}?timeframe=${encodeURIComponent(timeframe)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (!res.ok) throw new Error("Failed to fetch chart data");
    return res.json();
  },

  getLiveTick: async (token: string, symbol: string) => {
    const res = await fetch(
      `${API_URL}/scanner/live-tick/${encodeURIComponent(symbol)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (!res.ok) throw new Error("Failed to fetch live tick");
    return res.json();
  },
};