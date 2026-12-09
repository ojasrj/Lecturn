import { NextResponse, type NextRequest } from "next/server";
import { serverEnv } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

// Supabase's standard sign in email sends the presenter through Supabase and
// then here with a one-time code. The code only works in the browser that asked
// for the email, because the matching verifier is in a cookie there.
// The destination is fixed: nothing in the request can choose where to go next.
export async function GET(request: NextRequest): Promise<NextResponse> {
  const base = serverEnv().NEXT_PUBLIC_APP_URL;
  const code = request.nextUrl.searchParams.get("code");
  if (!code) return NextResponse.redirect(`${base}/sign-in?error=link`);

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(`${base}/sign-in?error=link`);

  return NextResponse.redirect(`${base}/app`);
}
