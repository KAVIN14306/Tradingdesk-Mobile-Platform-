// HTTP helper that can send requests from a chosen local (source) IP address.
// TradingDesk uses it so every user's broker calls leave the server from that user's own static IP.
import { Agent, fetch as ufetch } from 'undici';

const agents = new Map();
const agentFor = (ip) => { let a = agents.get(ip); if (!a) { a = new Agent({ localAddress: ip, keepAliveTimeout: 10_000 }); agents.set(ip, a); } return a; };
export const isIPv4 = (s) => typeof s === 'string' && /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(s);
export function fetchFrom(localAddress) {
  if (!localAddress) return (url, opts) => fetch(url, opts);
  const dispatcher = agentFor(localAddress);
  return async (url, opts) => {
    try { return await ufetch(url, { ...opts, dispatcher }); }
    catch (e) {
      const code = e?.cause?.code || e?.code;
      if (code === 'EADDRNOTAVAIL' || code === 'EINVAL') throw new Error(`The static IP ${localAddress} is not set up on the server yet. Ask the admin to run the secondary IP setup.`);
      throw e;
    }
  };
}
