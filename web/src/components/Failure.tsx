import { TriangleAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import type { ActionError } from "@/lib/action-result";

export function Failure({ error }: { error: ActionError }) {
  return (
    <Card role="alert">
      <CardContent className="flex items-center gap-3 py-6">
        <TriangleAlert className="size-5 shrink-0 text-destructive" />
        <div>
          <p className="font-medium">
            {error.code === "FORBIDDEN" ? "You do not have access to this page" : "This could not be loaded"}
          </p>
          <p className="text-muted-foreground">{error.message}</p>
        </div>
      </CardContent>
    </Card>
  );
}
