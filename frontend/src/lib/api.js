/**
 * Small fetch wrapper around the FashionPulse Flask API.
 */

export class ApiError extends Error {
  constructor(message, status = 0, details = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

export function buildQuery(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      search.set(key, value);
    }
  });
  const query = search.toString();
  return query ? `?${query}` : '';
}

async function parseError(response) {
  let payload = {};
  try {
    payload = await response.json();
  } catch {
    payload = {};
  }
  let message = payload.error || `Request failed with status ${response.status}.`;
  if (response.status === 413) {
    message = 'The uploaded file is too large. The maximum size is 10 MB.';
  }
  return new ApiError(message, response.status, payload.details || []);
}

export async function apiGet(path, params) {
  let response;
  try {
    response = await fetch(`/api${path}${buildQuery(params)}`, {
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new ApiError('Cannot reach the FashionPulse API. Make sure the Flask server is running.', 0);
  }
  if (!response.ok) {
    throw await parseError(response);
  }
  return response.json();
}

export async function apiPost(path, body) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method: 'POST',
      headers: body instanceof FormData ? undefined : { 'Content-Type': 'application/json' },
      body: body instanceof FormData ? body : JSON.stringify(body || {}),
    });
  } catch {
    throw new ApiError('Cannot reach the FashionPulse API. Make sure the Flask server is running.', 0);
  }
  if (!response.ok) {
    throw await parseError(response);
  }
  return response.json();
}

export async function apiDelete(path) {
  let response;
  try {
    response = await fetch(`/api${path}`, { method: 'DELETE' });
  } catch {
    throw new ApiError('Cannot reach the FashionPulse API. Make sure the Flask server is running.', 0);
  }
  if (!response.ok) {
    throw await parseError(response);
  }
  return response.json();
}

export function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function filenameFromResponse(response, fallback) {
  const header = response.headers.get('Content-Disposition') || '';
  const utf8Match = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf8Match) return decodeURIComponent(utf8Match[1].replace(/['"]/g, ''));
  const plainMatch = /filename="?([^";]+)"?/i.exec(header);
  return plainMatch ? plainMatch[1] : fallback;
}

async function downloadFrom(path, params, fallbackName) {
  let response;
  try {
    response = await fetch(`/api${path}${buildQuery(params)}`);
  } catch {
    throw new ApiError('Cannot reach the FashionPulse API. Make sure the Flask server is running.', 0);
  }
  if (!response.ok) {
    throw await parseError(response);
  }
  const blob = await response.blob();
  const filename = filenameFromResponse(response, fallbackName);
  triggerBlobDownload(blob, filename);
  return filename;
}

export function downloadSample(format) {
  return downloadFrom('/sample-data', { format }, `fashionpulse_sample_sales.${format}`);
}

export function downloadReport({ type = 'full', format = 'xlsx' }, filters = {}) {
  return downloadFrom(
    '/reports',
    { ...filters, type, format },
    `fashionpulse_${type}_report.${format}`,
  );
}
