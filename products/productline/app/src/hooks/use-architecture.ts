import { later } from "@/hooks/use-later";

/** archline's workspace on a project, loaded after the page; `ahead` fetches it before it is asked for (spec 091 FR-033). */
export const useArchitecture = later(() => import("@/components/productline/ArchitectureSide"), "the architecture couldn't be loaded");
