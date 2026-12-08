import { useEffect, useState } from 'react';

// Local: http://127.0.0.1:8000 | Production: set VITE_API_URL in Vercel (your Render backend URL)
export const API_URL = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');

// One request per endpoint, shared by every component (Hero, Footer, Contact... all need /profile)
const requests = {};

export function fetchApi(path) {
  if (!requests[path]) {
    requests[path] = fetch(`${API_URL}/api/${path}/`)
      .then((res) => {
        if (!res.ok) throw new Error(`API ${path}: ${res.status}`);
        return res.json();
      })
      .catch((err) => {
        delete requests[path]; // allow a retry on the next render
        throw err;
      });
  }
  return requests[path];
}

/**
 * Returns the fallback instantly, then swaps in live data from Django.
 * If the backend is asleep / offline / empty, the site keeps showing the fallback.
 */
export function useApi(path, fallback) {
  const [data, setData] = useState(fallback);

  useEffect(() => {
    let active = true;
    fetchApi(path)
      .then((json) => {
        const empty = Array.isArray(json) && json.length === 0;
        if (active && !empty) setData(json);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [path]);

  return data;
}

export async function postApi(path, body) {
  const res = await fetch(`${API_URL}/api/${path}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`API ${path}: ${res.status}`);
  return res.json();
}
// Ask the portfolio AI. history = last few {role, content} messages for follow-up questions.
export async function askApi(question, history = []) {
  const controller = new AbortController();
  // Render free tier can take ~60s to wake up, so allow a long timeout
  const timer = setTimeout(() => controller.abort(), 75000);
  try {
    const res = await fetch(`${API_URL}/api/ask/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, history }),
      signal: controller.signal,
    });
    let data = {};
    try {
      data = await res.json();
    } catch {
      /* non-JSON error page */
    }
    if (!res.ok) {
      const err = new Error(data.detail || 'Request failed');
      err.status = res.status;
      throw err;
    }
    return data.answer;
  } finally {
    clearTimeout(timer);
  }
}
// JD Match: returns { is_jd, fit, summary, matches, gaps, projects }
export async function jdMatchApi(jd) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 75000);
  try {
    const res = await fetch(`${API_URL}/api/jd-match/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jd }),
      signal: controller.signal,
    });
    let data = {};
    try {
      data = await res.json();
    } catch {
      /* non-JSON error page */
    }
    if (!res.ok) {
      const err = new Error(data.detail || 'Request failed');
      err.status = res.status;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}