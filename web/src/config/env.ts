// Único lugar do front que lê import.meta.env (regra G5) e conhece endereço da API (regra R1).
// O `npm run up` passa VITE_API_URL com a porta da API desta cópia.
export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000'
