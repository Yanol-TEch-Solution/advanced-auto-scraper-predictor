"use server";

import type { ActionResult } from "@/lib/action-result";
import { backendJson, validated } from "@/lib/backend-fetch";
import type { EntityKind, EntityProfile } from "@/lib/types";
import { entityRequestSchema } from "@/lib/validators/entities";

export async function getEntityAction(input: { kind: EntityKind; id: number }): Promise<ActionResult<EntityProfile>> {
  return validated(entityRequestSchema, input, ({ kind, id }) =>
    backendJson<EntityProfile>(`/entities/${kind}/${id}`)
  );
}
