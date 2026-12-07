export async function loadCatalogue() {
  let response;
  try {
    response = await fetch("/api/catalogue");
  } catch {
    return { state: "down" };
  }

  if (!response.ok) return { state: "down" };

  let body;
  try {
    body = await response.json();
  } catch {
    return { state: "down" };
  }

  if (!body || !Array.isArray(body.items)) return { state: "hello" };
  return { state: "ok", items: body.items };
}
