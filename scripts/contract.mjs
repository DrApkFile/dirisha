// Prints the parts of Sign-Speak's published API contract that Dirisha relies on.
const get = async (u) => (await fetch(u)).json();
const rest = await get("https://api.sign-speak.com/v1/openapi.json");
const pick = (path, method) => JSON.stringify(rest.paths?.[path]?.[method]?.requestBody?.content?.["application/json"]?.schema ?? null);
const deref = (schema, depth = 0) => {
  if (!schema || depth > 6) return schema;
  if (schema.$ref) return deref(rest.components.schemas[schema.$ref.split("/").pop()], depth + 1);
  if (Array.isArray(schema)) return schema.map((s) => deref(s, depth + 1));
  if (typeof schema === "object") return Object.fromEntries(Object.entries(schema).map(([k, v]) => [k, typeof v === "object" ? deref(v, depth + 1) : v]));
  return schema;
};
for (const [p, m] of [["/feedback", "post"], ["/realtime/client_secrets", "post"], ["/sign/generations", "post"], ["/sign/translations", "post"]]) {
  const s = rest.paths?.[p]?.[m]?.requestBody?.content?.["application/json"]?.schema;
  console.log(`=== ${m.toUpperCase()} ${p}`);
  console.log(JSON.stringify(deref(s)).slice(0, 6000));
}
const asyncapi = await get("https://api.sign-speak.com/v1/asyncapi.json");
console.log("=== asyncapi message names");
console.log(JSON.stringify(Object.keys(asyncapi.components?.messages ?? {})));
