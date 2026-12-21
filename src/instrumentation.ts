export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const [dns, net] = await Promise.all([import("node:dns"), import("node:net")]);
    if (typeof dns.setDefaultResultOrder === "function") {
      dns.setDefaultResultOrder("ipv4first");
    }
    if (typeof net.setDefaultAutoSelectFamily === "function") {
      net.setDefaultAutoSelectFamily(false);
    }
  }
}
