import { z } from "zod";
import { ENTITY_KINDS } from "@/lib/types";
import { entityId } from "@/lib/validators/search-params";

export const entityRequestSchema = z.strictObject({
  kind: z.enum(ENTITY_KINDS),
  id: entityId,
});
