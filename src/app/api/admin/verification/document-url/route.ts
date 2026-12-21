import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminApi } from "@/lib/auth/rbac";
import { isSupabaseConfigured } from "@/lib/utils";

export async function GET(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }

  const auth = await requireAdminApi();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { searchParams } = new URL(request.url);
  const path = searchParams.get("path");
  if (
    !path ||
    path.includes("..") ||
    path.includes("\\") ||
    path.includes("\0") ||
    path.startsWith("/") ||
    path.includes("//") ||
    !/^[0-9a-f-]{36}\/[0-9a-f-]{36}\/verification\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,199}$/i.test(path)
  ) {
    return NextResponse.json({ error: "Invalid verification document path" }, { status: 400 });
  }

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json(
      { error: "Document signing service is unavailable." },
      { status: 503 }
    );
  }
  const { data: docRow } = await admin
    .from("verification_documents")
    .select("id")
    .eq("storage_bucket", "verification-documents")
    .eq("storage_path", path)
    .maybeSingle();

  if (!docRow) {
    return NextResponse.json({ error: "Verification document not found" }, { status: 404 });
  }

  const { data, error } = await admin.storage
    .from("verification-documents")
    .createSignedUrl(path, 120);

  if (error || !data?.signedUrl) {
    return NextResponse.json({ error: "Could not generate signed URL" }, { status: 500 });
  }

  return NextResponse.redirect(data.signedUrl);
}
