export async function POST(req: Request): Promise<Response> {
  const event = (await req.json()) as { type: string };
  return Response.json({ received: event.type });
}
