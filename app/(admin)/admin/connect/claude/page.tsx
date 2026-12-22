import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Bot } from "lucide-react";
import { AdminSessionUnavailableError, getAdminSession } from "@/lib/admin/auth";
import { listConnections, validateAuthorizeRequest } from "@/lib/mcp/oauth";
import { maskEmail } from "@/lib/mcp/oauth-rules";
import { MCP_OWNER_EMAIL, MCP_PROFILE_USERNAME } from "@/lib/mcp/owner";
import { ConnectClaudeForm, ConnectionsList } from "./connect-claude";
import type { AuthorizeParams } from "./types";

export const dynamic = "force-dynamic";

type Search = Record<string, string | string[] | undefined>;

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-cream-2/40 p-4 sm:p-6">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-forest-600 text-cream">
            <Bot className="h-6 w-6" aria-hidden />
          </span>
          <h1 className="mt-4 font-display text-2xl font-semibold text-ink">Claude към админа</h1>
          <p className="mt-1 text-sm text-ink-soft">Healthy &amp; Confident</p>
        </div>
        <div className="rounded-2xl border border-ink/10 bg-white p-6 shadow-soft">{children}</div>
      </div>
    </div>
  );
}

type Props = { searchParams: Promise<Search> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return one((await searchParams).client_id) ? { title: "Свържи Claude" } : {};
}

/** Скритият списък с връзки — само за профил zefir. За всеки друг е 404. */
async function ConnectionsPage() {
  let session: Awaited<ReturnType<typeof getAdminSession>> = null;
  try {
    session = await getAdminSession();
  } catch (err) {
    if (!(err instanceof AdminSessionUnavailableError)) throw err;
  }
  if (session?.username !== MCP_PROFILE_USERNAME) notFound();
  const connections = await listConnections();
  return (
    <Shell>
      <p className="text-sm leading-relaxed text-ink">
        Свързаните Claude-и. Код за нова връзка идва само на {maskEmail(MCP_OWNER_EMAIL)}.
      </p>
      <ConnectionsList initial={connections} />
    </Shell>
  );
}

/** Със заявка от Claude — формата за разрешение; без нея — списъкът за zefir. */
export default async function ConnectClaudePage({ searchParams }: Props) {
  const query = await searchParams;
  if (!one(query.client_id)) return <ConnectionsPage />;

  const params: AuthorizeParams = {
    clientId: one(query.client_id),
    redirectUri: one(query.redirect_uri),
    responseType: one(query.response_type),
    codeChallenge: one(query.code_challenge),
    codeChallengeMethod: one(query.code_challenge_method),
    state: one(query.state),
  };
  const check = await validateAuthorizeRequest({
    clientId: params.clientId,
    redirectUri: params.redirectUri,
    codeChallenge: params.codeChallenge,
    codeChallengeMethod: params.codeChallengeMethod,
    responseType: params.responseType,
  });

  if (!check.ok) {
    return (
      <Shell>
        <p className="text-sm leading-relaxed text-ink">{check.message}</p>
      </Shell>
    );
  }

  return (
    <Shell>
      <ConnectClaudeForm
        params={params}
        clientName={check.client.name || "Claude"}
        redirectHost={new URL(params.redirectUri).host}
        sendTo={maskEmail(MCP_OWNER_EMAIL)}
      />
    </Shell>
  );
}
