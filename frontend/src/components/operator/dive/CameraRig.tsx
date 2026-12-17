"use client";

import { useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CAMERA_FOV, CAMERA_Z, type SceneAnim } from "../types";

const FOV_PER_SPEED = 0.9; // extra degrees of FOV per world unit/second of camera speed
const FOV_KICK_MAX = 30;

/** Moves the camera along z from the timeline and widens the FOV with speed. */
export default function CameraRig({ anim }: { anim: RefObject<SceneAnim> }) {
  const lastZ = useRef(CAMERA_Z);

  useFrame((state, delta) => {
    const camera = state.camera as THREE.PerspectiveCamera;
    const z = anim.current.camZ;
    const speed = delta > 0 ? Math.abs(z - lastZ.current) / delta : 0;
    lastZ.current = z;

    camera.position.z = z;
    const targetFov = CAMERA_FOV + Math.min(speed * FOV_PER_SPEED, FOV_KICK_MAX);
    const nextFov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-delta * 8));
    if (Math.abs(nextFov - camera.fov) > 0.01) {
      camera.fov = nextFov;
      camera.updateProjectionMatrix();
    }
  });

  return null;
}
