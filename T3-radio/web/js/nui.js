const RESOURCE = (typeof GetParentResourceName === 'function' && GetParentResourceName()) || 'T3-radio';

export async function post(name, body = {}) {
  try {
    const response = await fetch(`https://${RESOURCE}/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify(body),
    });
    if (!response.ok) return {};
    return await response.json();
  } catch {
    return {};
  }
}
