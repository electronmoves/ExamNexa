const BASE = '/api';

async function request(url, options = {}) {
  const res = await fetch(`${BASE}${url}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    ...options
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_) {
    data = { error: text || 'Unexpected response' };
  }
  if (!res.ok) {
    const errMsg =
      data?.error ||
      (Array.isArray(data?.errors) ? data.errors.join('\n') : `Request failed (${res.status})`);
    const err = new Error(errMsg);
    err.data = data;
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  getSets: () => request('/sets'),
  validateImport: (rawJson, setTitle = '') =>
    request('/sets/validate', {
      method: 'POST',
      body: JSON.stringify({ rawJson, setTitle })
    }),
  importSet: (rawJson, setTitle = '', skipDuplicates = true) =>
    request('/sets/import', {
      method: 'POST',
      body: JSON.stringify({ rawJson, setTitle, skipDuplicates })
    }),
  deleteSet: (id) => request(`/sets/${id}`, { method: 'DELETE' }),

  updateQuestion: (id, payload) =>
    request(`/questions/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),

  createAttempt: (payload) =>
    request('/attempts', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  getAttempts: () => request('/attempts'),
  getAttempt: (id) => request(`/attempts/${id}`),
  saveProgress: (id, payload) =>
    request(`/attempts/${id}/progress`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  submitAttempt: (id, payload) =>
    request(`/attempts/${id}/submit`, {
      method: 'POST',
      body: JSON.stringify(payload)
    }),
  deleteAttempt: (id) => request(`/attempts/${id}`, { method: 'DELETE' }),

  getAnalytics: () => request('/analytics'),

  restoreBackup: (backupObject) =>
    request('/backup/restore', {
      method: 'POST',
      body: JSON.stringify(backupObject)
    })
};
