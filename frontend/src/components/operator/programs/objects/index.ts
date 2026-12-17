import type { ComponentType } from "react";
import type { Project } from "@/data/projects";
import Aios from "./Aios";
import Luma from "./Luma";
import Simulr from "./Simulr";
import type { ProgramObjectProps } from "./types";

export const PROGRAM_OBJECTS: Record<Project["id"], ComponentType<ProgramObjectProps>> = {
  aios: Aios,
  studiorig: Luma, // StudioRig keeps the Luma object: sheets flowing through a pipeline
  simulr: Simulr,
};
