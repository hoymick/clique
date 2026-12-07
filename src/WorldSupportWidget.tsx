import { useRef } from "react";
import { IDKitRequestWidget } from "@worldcoin/idkit";
import { proofOfHuman, type RpContext } from "@worldcoin/idkit-core";

export type Challenge = {
  app_id: `app_${string}`;
  action: string;
  signal: string;
  environment: "production" | "staging";
  rp_context: RpContext;
};

export default function WorldSupportWidget({ challenge, endpoint, finished, close }: {
  challenge: Challenge; endpoint: string; finished: (count: number, added: boolean) => void; close: () => void;
}) {
  const verified = useRef<{ count: number; added: boolean } | undefined>(undefined);
  return <IDKitRequestWidget
    open onOpenChange={open => { if (!open) close(); }}
    app_id={challenge.app_id} action={challenge.action} environment={challenge.environment}
    rp_context={challenge.rp_context} allow_legacy_proofs={false}
    preset={proofOfHuman({ signal: challenge.signal })}
    handleVerify={async proof => {
      const response = await fetch(endpoint + "/verify", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(proof),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "World ID verification failed.");
      verified.current = body;
    }}
    onSuccess={() => { if (verified.current) finished(verified.current.count, verified.current.added); }}
  />;
}
