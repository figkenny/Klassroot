// TEST ONLY: stands in for the real superjson when the package registry is unreachable (plain data round-trips as JSON).
export default { stringify: (v: unknown) => JSON.stringify(v), parse: <T = unknown>(s: string): T => JSON.parse(s) as T };
