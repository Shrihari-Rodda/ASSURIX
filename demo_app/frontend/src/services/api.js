/**
 * Centralized API service for ASSURIX Pay.
 *
 * Mirrors the REAL endpoints in demo_app/main.py (port 8001). Nothing here
 * invents functionality the backend does not have; see LIMITATIONS below.
 *
 * LIMITATIONS (backend has no API for these, so the UI shows "unavailable"):
 * - No registration endpoint
 * - No transaction LIST endpoint (we walk GET /transactions/{id} instead)
 * - No wallet top-up endpoint
 * - No orders / refunds / user-to-user transfer endpoints
 */

import axios from "axios";

export const API_BASE_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8001";
const TOKEN_KEY = "assurix_pay_token";

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token) => localStorage.setItem(TOKEN_KEY, token);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { "Content-Type": "application/json" },
  timeout: 10000,
});

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Normalize errors into { status, message } so pages never parse axios errors.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const normalized = {
      status,
      message:
        error.response?.data?.detail ||
        (status ? `Request failed with status ${status}` : error.message || "Network error"),
      raw: error,
    };
    // Expired/invalid session: drop the token so the router can bounce to /login.
    if (status === 401 && getToken()) {
      clearToken();
      if (!window.location.pathname.startsWith("/login")) {
        window.location.replace("/login");
      }
    }
    return Promise.reject(normalized);
  }
);

// ---------------------------------------------------------------------------
// Real backend endpoints (1:1 with demo_app/main.py)
// ---------------------------------------------------------------------------

export async function login(username, password) {
  const { data } = await api.post("/login", { username, password });
  return data; // { access_token, token_type, user: ProfileResponse }
}

export async function getProfile() {
  const { data } = await api.get("/profile");
  return data; // ProfileResponse
}

export async function updateProfile(payload) {
  // Backend accepts full_name / email only (others are mass-assignment traps).
  const body = {};
  if (payload.full_name !== undefined) body.full_name = payload.full_name;
  if (payload.email !== undefined) body.email = payload.email;
  const { data } = await api.put("/profile", body);
  return data; // ProfileResponse
}

export async function getTransaction(id) {
  const { data } = await api.get(`/transactions/${id}`);
  return data; // TransactionResponse
}

export async function createPayment(payload) {
  const { data } = await api.post("/payments", payload);
  return data; // PaymentResponse (201)
}

export async function listAdminUsers() {
  const { data } = await api.get("/admin/users");
  return data; // ProfileResponse[]
}

/**
 * The backend has no GET /transactions list endpoint, so we walk the in-memory
 * store via GET /transactions/{id} starting at id 1 until we hit a 404.
 * Bounded to MAX_SCAN_IDS to keep this safe; returns transactions sorted by id.
 */
const MAX_SCAN_IDS = 100;

export async function listTransactions() {
  const results = await Promise.allSettled(
    Array.from({ length: MAX_SCAN_IDS }, (_, i) => api.get(`/transactions/${i + 1}`))
  );
  const transactions = [];
  for (const result of results) {
    if (result.status === "fulfilled" && result.value?.data?.id != null) {
      transactions.push(result.value.data);
      // Stop early once we pass a gap at the tail of the id space.
    }
  }
  return transactions.sort((a, b) => a.id - b.id);
}

export default api;
