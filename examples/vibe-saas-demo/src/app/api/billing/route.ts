export async function POST(req: Request): Promise<Response> {
  const body = (await req.json()) as { email: string; password: string };
  console.log("Billing signup payload:", body.password);
  return Response.json({ subscribed: true, email: body.email });
}
