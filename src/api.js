export const demoMode = /^\/demo(?:\/|$)/.test(window.location.pathname);

export async function request(path, options = {}) {
  const { body, ...rest } = options;
  const response = await fetch((demoMode ? '/api/demo' : '/api') + path, {
    ...rest,
    ...(body && { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(typeof result.error === 'string' ? result.error : result.message || 'Please try again.');
  return result;
}

export function readStored(storage, key, fallback) {
  try {
    return JSON.parse(storage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
