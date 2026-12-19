import {
  FORBIDDEN_KEEPER_BITS,
  KEEPER_PERMISSION,
  PermissionBit,
} from "../config/constants.js";

export function hasBit(permission: number, bit: number): boolean {
  return (permission & (1 << bit)) !== 0;
}

export function describePermission(permission: number): string[] {
  return Object.entries(PermissionBit)
    .filter(([, bit]) => hasBit(permission, bit))
    .map(([name]) => name);
}

export type PermissionAudit = {
  ok: boolean;
  permission: number;
  granted: string[];
  problems: string[];
};

/**
 * Audits a position's on-chain delegate_permission. The keeper must refuse to
 * act on any position whose mask is not exactly KEEPER_PERMISSION: anything
 * wider means the delegate can move tokens to an arbitrary destination, and
 * anything narrower means a keeper action will fail mid-flight.
 */
export function auditKeeperPermission(permission: number): PermissionAudit {
  const problems: string[] = [];

  for (const bit of FORBIDDEN_KEEPER_BITS) {
    if (hasBit(permission, bit)) {
      const name = Object.entries(PermissionBit).find(
        ([, b]) => b === bit,
      )?.[0];
      problems.push(
        `forbidden bit set: ${name} (allows an arbitrary token destination)`,
      );
    }
  }

  if (permission !== KEEPER_PERMISSION) {
    problems.push(
      `mask is ${permission}, expected exactly ${KEEPER_PERMISSION}`,
    );
  }

  return {
    ok: problems.length === 0,
    permission,
    granted: describePermission(permission),
    problems,
  };
}
