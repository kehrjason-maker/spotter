export function GET() {
  return Response.json(
    { release: process.env.NEXT_PUBLIC_RELEASE_ID },
    {
      headers: { "Cache-Control": "no-store, max-age=0" },
    },
  );
}
