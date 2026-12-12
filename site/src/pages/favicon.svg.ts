import { mark } from "../icon";

export const GET = () => new Response(mark, { headers: { "Content-Type": "image/svg+xml" } });
