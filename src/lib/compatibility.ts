import type {
  CompatibilityIssue,
  CompatibilityResult,
  CompatibilityRule,
  ProductRecord,
  QuotationSystemType,
} from './catalog-types';

export interface SelectedProductEntry {
  product: ProductRecord;
  quantity: number;
}

function readNumSpec(product: ProductRecord, keys: readonly string[]): number | null {
  const specs = product.specifications || {};
  for (const key of keys) {
    const raw = specs[key];
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    if (typeof raw === 'string' && raw.trim() !== '') {
      const cleaned = raw.trim().replace(/[^0-9.\-]/g, '');
      const parsed = Number(cleaned);
      if (cleaned !== '' && Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

function readStrSpec(product: ProductRecord, keys: readonly string[]): string | null {
  const specs = product.specifications || {};
  for (const key of keys) {
    const raw = specs[key];
    if (typeof raw === 'string' && raw.trim() !== '') return raw.trim().toLowerCase();
  }
  return null;
}

function categoryMatches(product: ProductRecord, slug: string): boolean {
  return (product.category?.slug || '').toLowerCase() === slug.toLowerCase();
}

function getByCategory(entries: SelectedProductEntry[], slug: string): SelectedProductEntry[] {
  return entries.filter((e) => categoryMatches(e.product, slug));
}

function parseRuleNumber(config: Record<string, unknown>, key: string): number | null {
  const val = config[key];
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function parseRuleStringList(config: Record<string, unknown>, key: string): string[] {
  const val = config[key];
  if (Array.isArray(val)) {
    return val.map((x) => String(x).trim().toLowerCase()).filter(Boolean);
  }
  if (typeof val === 'string' && val.trim() !== '') {
    return val.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  }
  return [];
}

/**
 * Modular server-side solar compatibility engine.
 *
 * Core safety guarantees:
 * - Never trusts browser-supplied compatibility flags.
 * - Never silently passes missing technical specifications as compatible — returns `needs_info`.
 * - Evaluates both built-in engineering checks (when relevant products are paired)
 *   and administrator-managed `product_compatibility_rules`.
 */
export function evaluateCompatibility(
  entries: SelectedProductEntry[],
  rules: CompatibilityRule[],
  systemType: QuotationSystemType = 'not-specified'
): CompatibilityResult {
  const issues: CompatibilityIssue[] = [];
  const warnings: CompatibilityIssue[] = [];
  const missingInfo: CompatibilityIssue[] = [];
  let evaluatedRuleCount = 0;

  const pushIssue = (issue: CompatibilityIssue) => {
    if (issue.severity === 'needs_info') missingInfo.push(issue);
    else if (issue.severity === 'warning') warnings.push(issue);
    else issues.push(issue);
  };

  const panels = getByCategory(entries, 'solar-panels');
  const inverters = getByCategory(entries, 'inverters');
  const batteries = getByCategory(entries, 'batteries');
  const acdbs = getByCategory(entries, 'acdb');
  const dcdbs = getByCategory(entries, 'dcdb');
  const cables = getByCategory(entries, 'wires-and-cables');

  // 1. System-type level structural checks (no invented specs)
  if ((systemType === 'off-grid' || systemType === 'hybrid') && batteries.length === 0 && inverters.length > 0) {
    evaluatedRuleCount += 1;
    pushIssue({
      code: 'SYSTEM_MISSING_BATTERY',
      severity: 'error',
      message: `${systemType === 'off-grid' ? 'Off-grid' : 'Hybrid'} systems require at least one battery selection.`,
    });
  }

  if (systemType === 'on-grid' && batteries.length > 0) {
    evaluatedRuleCount += 1;
    pushIssue({
      code: 'ON_GRID_BATTERY_CONFLICT',
      severity: 'error',
      message: 'Standard on-grid solar systems do not use a battery bank. Choose a Hybrid or Off-Grid architecture or remove the battery.',
      affectedProductIds: batteries.map((b) => b.product.id),
    });
  }

  // 2. Built-in electrical checks when panels + inverter are both selected
  if (panels.length > 0 && inverters.length > 0) {
    for (const invEntry of inverters) {
      const inv = invEntry.product;
      const invType = readStrSpec(inv, ['inverter_type', 'system_type', 'type']);
      if (invType && systemType !== 'not-specified' && systemType !== 'custom') {
        evaluatedRuleCount += 1;
        if (!invType.includes(systemType)) {
          pushIssue({
            code: 'INVERTER_SYSTEM_TYPE_MISMATCH',
            severity: 'error',
            message: `Inverter "${inv.name}" is specified as "${invType}" and does not match selected system type "${systemType}".`,
            affectedProductIds: [inv.id],
          });
        }
      }

      const maxDcPowerW = readNumSpec(inv, ['max_dc_input_w', 'max_pv_power_w', 'max_dc_power_w']);
      const ratedAcPowerKw = readNumSpec(inv, ['rated_power_kw', 'capacity_kw']);
      const maxDcLimitW = maxDcPowerW ?? (ratedAcPowerKw !== null ? ratedAcPowerKw * 1000 : null);
      const maxDcVoltageV = readNumSpec(inv, ['max_dc_voltage_v', 'max_input_voltage_v']);
      const minMpptVoltageV = readNumSpec(inv, ['min_mppt_voltage_v', 'mppt_min_v']);

      // Panel DC wattage vs inverter DC input capacity (only evaluated when specs exist)
      if (inverters.length === 1) {
        let totalPanelW = 0;
        const missingPanelWIds: string[] = [];
        for (const pEntry of panels) {
          const wp = readNumSpec(pEntry.product, ['wattage_wp', 'power_wp', 'rated_power_w']);
          if (wp === null) missingPanelWIds.push(pEntry.product.id);
          else totalPanelW += wp * pEntry.quantity;
        }

        if (maxDcLimitW === null || missingPanelWIds.length > 0) {
          evaluatedRuleCount += 1;
          const missingFields: string[] = [];
          if (maxDcLimitW === null) missingFields.push(`inverter "${inv.name}": max_dc_input_w or rated_power_kw`);
          if (missingPanelWIds.length > 0) missingFields.push('panel wattage_wp specification');
          pushIssue({
            code: 'MISSING_POWER_SPEC',
            severity: 'needs_info',
            message: `Cannot verify panel-to-inverter power sizing because required technical specs are missing: ${missingFields.join(', ')}.`,
            affectedProductIds: [inv.id, ...missingPanelWIds],
            missingFields,
          });
        } else {
          evaluatedRuleCount += 1;
          // Respect explicit dc_oversize_ratio spec when set; default 1.0x only if max_dc_input_w absent
          const oversizeFactor =
            maxDcPowerW !== null ? 1.0 : (readNumSpec(inv, ['max_dc_oversize_ratio']) ?? 1.0);
          const allowedMaxW = maxDcLimitW * oversizeFactor;
          if (totalPanelW > allowedMaxW) {
            pushIssue({
              code: 'PANEL_OVER_INVERTER_CAPACITY',
              severity: 'error',
              message: `Total solar panel wattage (${totalPanelW.toLocaleString('en-IN')} Wp) exceeds the documented DC input limit (${Math.round(allowedMaxW).toLocaleString('en-IN')} W) for inverter "${inv.name}".`,
              affectedProductIds: [inv.id, ...panels.map((p) => p.product.id)],
            });
          }
        }
      }

      // Panel Voc vs inverter max DC voltage (single-panel safety floor)
      for (const pEntry of panels) {
        const voc = readNumSpec(pEntry.product, ['voc_v', 'open_circuit_voltage_v']);
        if (maxDcVoltageV === null || voc === null) {
          evaluatedRuleCount += 1;
          const missingFields: string[] = [];
          if (maxDcVoltageV === null) missingFields.push(`inverter "${inv.name}": max_dc_voltage_v`);
          if (voc === null) missingFields.push(`panel "${pEntry.product.name}": voc_v`);
          pushIssue({
            code: 'MISSING_VOLTAGE_SPEC',
            severity: 'needs_info',
            message: `Cannot verify DC voltage compatibility due to missing specification: ${missingFields.join(', ')}.`,
            affectedProductIds: [inv.id, pEntry.product.id],
            missingFields,
          });
        } else {
          evaluatedRuleCount += 1;
          if (voc > maxDcVoltageV) {
            pushIssue({
              code: 'PANEL_VOC_EXCEEDS_INVERTER',
              severity: 'error',
              message: `Panel "${pEntry.product.name}" open-circuit voltage (${voc} V) exceeds inverter "${inv.name}" max DC input voltage (${maxDcVoltageV} V).`,
              affectedProductIds: [inv.id, pEntry.product.id],
            });
          } else if (minMpptVoltageV !== null && voc * pEntry.quantity < minMpptVoltageV) {
            warnings.push({
              code: 'STRING_VOLTAGE_BELOW_MPPT',
              severity: 'warning',
              message: `Combined Voc (${(voc * pEntry.quantity).toFixed(1)} V) for "${pEntry.product.name}" appears below inverter "${inv.name}" MPPT minimum (${minMpptVoltageV} V). Confirm string design during site survey.`,
              affectedProductIds: [inv.id, pEntry.product.id],
            });
          }
        }
      }
    }
  }

  // 3. Built-in battery <-> inverter compatibility
  if (batteries.length > 0 && inverters.length > 0) {
    for (const invEntry of inverters) {
      const inv = invEntry.product;
      const invBattV = readNumSpec(inv, ['battery_voltage_v', 'dc_bus_voltage_v']);
      const invChem = readStrSpec(inv, ['supported_battery_chemistry', 'battery_chemistry']);

      for (const bEntry of batteries) {
        const batt = bEntry.product;
        const battV = readNumSpec(batt, ['voltage_v', 'battery_voltage_v', 'nominal_voltage_v']);
        const battChem = readStrSpec(batt, ['chemistry', 'battery_chemistry']);

        if (invBattV === null || battV === null) {
          evaluatedRuleCount += 1;
          const missingFields: string[] = [];
          if (invBattV === null) missingFields.push(`inverter "${inv.name}": battery_voltage_v`);
          if (battV === null) missingFields.push(`battery "${batt.name}": voltage_v`);
          pushIssue({
            code: 'MISSING_BATTERY_VOLTAGE',
            severity: 'needs_info',
            message: `Cannot verify battery voltage compatibility due to missing specification: ${missingFields.join(', ')}.`,
            affectedProductIds: [inv.id, batt.id],
            missingFields,
          });
        } else {
          evaluatedRuleCount += 1;
          // Single battery must divide evenly into inverter DC bus voltage (series bank)
          const ratio = invBattV / battV;
          if (battV > invBattV || Math.abs(Math.round(ratio) - ratio) > 1e-4) {
            pushIssue({
              code: 'BATTERY_VOLTAGE_MISMATCH',
              severity: 'error',
              message: `Battery "${batt.name}" (${battV} V) cannot form a matching bank for inverter "${inv.name}" (${invBattV} V).`,
              affectedProductIds: [inv.id, batt.id],
            });
          } else if (Math.round(ratio) > 1 && bEntry.quantity % Math.round(ratio) !== 0) {
            const needed = Math.round(ratio);
            pushIssue({
              code: 'BATTERY_SERIES_COUNT_INVALID',
              severity: 'error',
              message: `Inverter "${inv.name}" (${invBattV} V) requires "${batt.name}" (${battV} V) in multiples of ${needed} units (currently ${bEntry.quantity}).`,
              affectedProductIds: [inv.id, batt.id],
            });
          }
        }

        if (invChem && battChem) {
          evaluatedRuleCount += 1;
          const allowedChems = invChem.split(/[,/|]+/).map((s) => s.trim()).filter(Boolean);
          if (allowedChems.length > 0 && !allowedChems.some((c) => battChem.includes(c) || c.includes(battChem))) {
            pushIssue({
              code: 'BATTERY_CHEMISTRY_MISMATCH',
              severity: 'error',
              message: `Battery chemistry "${battChem}" for "${batt.name}" is not listed as supported by inverter "${inv.name}" (${invChem}).`,
              affectedProductIds: [inv.id, batt.id],
            });
          }
        } else if (invChem || battChem) {
          evaluatedRuleCount += 1;
          pushIssue({
            code: 'MISSING_BATTERY_CHEMISTRY',
            severity: 'needs_info',
            message: `Battery chemistry check requires both inverter supported_battery_chemistry and battery chemistry specs for "${inv.name}" and "${batt.name}".`,
            affectedProductIds: [inv.id, batt.id],
            missingFields: [
              ...(invChem ? [] : [`inverter "${inv.name}": supported_battery_chemistry`]),
              ...(battChem ? [] : [`battery "${batt.name}": chemistry`]),
            ],
          });
        }
      }
    }
  }

  // 4. Phase consistency across inverters, ACDB, and other phased components
  const phasedEntries = entries.filter((e) => readStrSpec(e.product, ['phase']) !== null);
  if (phasedEntries.length >= 2) {
    evaluatedRuleCount += 1;
    const distinctPhases = new Set(phasedEntries.map((e) => readStrSpec(e.product, ['phase'])));
    if (distinctPhases.size > 1) {
      pushIssue({
        code: 'PHASE_MISMATCH',
        severity: 'error',
        message: `Selected products mix incompatible phase configurations (${[...distinctPhases].join(' vs ')}).`,
        affectedProductIds: phasedEntries.map((e) => e.product.id),
      });
    }
  }

  // 5. Evaluate admin-configured DB rules
  for (const rule of rules) {
    if (!rule.is_active) continue;
    evaluatedRuleCount += 1;
    const cfg = rule.rule_config || {};
    const severity = rule.severity === 'warning' ? 'warning' : 'error';

    switch (rule.rule_type) {
      case 'required_category': {
        const triggerCat = String(cfg.when_category_slug || '').toLowerCase();
        const requiredCat = String(cfg.require_category_slug || '').toLowerCase();
        const reqSystemTypes = parseRuleStringList(cfg, 'system_types');
        const systemMatches =
          reqSystemTypes.length === 0 || reqSystemTypes.includes(systemType.toLowerCase());

        if (
          systemMatches &&
          triggerCat &&
          requiredCat &&
          entries.some((e) => categoryMatches(e.product, triggerCat)) &&
          !entries.some((e) => categoryMatches(e.product, requiredCat))
        ) {
          pushIssue({
            code: 'RULE_REQUIRED_CATEGORY',
            ruleId: rule.id,
            ruleName: rule.name,
            severity,
            message:
              String(cfg.message || '').trim() ||
              `Rule "${rule.name}": Selection containing "${triggerCat}" also requires "${requiredCat}".`,
          });
        }
        break;
      }

      case 'mutually_exclusive_products': {
        const links = rule.product_links || [];
        const excludedIds = new Set(links.map((l) => l.product_id));
        const matched = entries.filter((e) => excludedIds.has(e.product.id));
        if (matched.length >= 2) {
          pushIssue({
            code: 'RULE_MUTUALLY_EXCLUSIVE',
            ruleId: rule.id,
            ruleName: rule.name,
            severity,
            message:
              String(cfg.message || '').trim() ||
              `Rule "${rule.name}": Selected products (${matched.map((m) => m.product.name).join(', ')}) cannot be combined in the same quotation.`,
            affectedProductIds: matched.map((m) => m.product.id),
          });
        }
        break;
      }

      case 'string_panel_count': {
        const minCount = parseRuleNumber(cfg, 'min_panels');
        const maxCount = parseRuleNumber(cfg, 'max_panels');
        const totalPanels = panels.reduce((sum, p) => sum + p.quantity, 0);
        if (panels.length > 0) {
          if (minCount !== null && totalPanels < minCount) {
            pushIssue({
              code: 'RULE_MIN_PANELS',
              ruleId: rule.id,
              ruleName: rule.name,
              severity,
              message:
                String(cfg.message || '').trim() ||
                `Rule "${rule.name}": Minimum ${minCount} solar panels required (selected ${totalPanels}).`,
              affectedProductIds: panels.map((p) => p.product.id),
            });
          }
          if (maxCount !== null && totalPanels > maxCount) {
            pushIssue({
              code: 'RULE_MAX_PANELS',
              ruleId: rule.id,
              ruleName: rule.name,
              severity,
              message:
                String(cfg.message || '').trim() ||
                `Rule "${rule.name}": Maximum ${maxCount} solar panels allowed (selected ${totalPanels}).`,
              affectedProductIds: panels.map((p) => p.product.id),
            });
          }
        }
        break;
      }

      case 'panel_inverter_voltage': {
        const maxAllowedVoc = parseRuleNumber(cfg, 'max_voc_v');
        if (maxAllowedVoc !== null) {
          for (const p of panels) {
            const voc = readNumSpec(p.product, ['voc_v', 'open_circuit_voltage_v']);
            if (voc === null) {
              pushIssue({
                code: 'RULE_MISSING_SPEC',
                ruleId: rule.id,
                ruleName: rule.name,
                severity: 'needs_info',
                message: `Rule "${rule.name}": Panel "${p.product.name}" is missing voc_v specification.`,
                affectedProductIds: [p.product.id],
                missingFields: ['voc_v'],
              });
            } else if (voc > maxAllowedVoc) {
              pushIssue({
                code: 'RULE_PANEL_VOLTAGE_EXCEEDED',
                ruleId: rule.id,
                ruleName: rule.name,
                severity,
                message:
                  String(cfg.message || '').trim() ||
                  `Rule "${rule.name}": Panel "${p.product.name}" Voc (${voc} V) exceeds configured limit (${maxAllowedVoc} V).`,
                affectedProductIds: [p.product.id],
              });
            }
          }
        }
        break;
      }

      case 'panel_inverter_power': {
        const maxRatio = parseRuleNumber(cfg, 'max_dc_ac_ratio');
        if (maxRatio !== null && panels.length > 0 && inverters.length > 0) {
          const totalPanelW = panels.reduce(
            (sum, p) => sum + (readNumSpec(p.product, ['wattage_wp', 'power_wp']) ?? 0) * p.quantity,
            0
          );
          const totalInvW = inverters.reduce(
            (sum, i) => sum + (readNumSpec(i.product, ['rated_power_kw', 'capacity_kw']) ?? 0) * 1000 * i.quantity,
            0
          );
          if (totalPanelW <= 0 || totalInvW <= 0) {
            pushIssue({
              code: 'RULE_MISSING_POWER_SPEC',
              ruleId: rule.id,
              ruleName: rule.name,
              severity: 'needs_info',
              message: `Rule "${rule.name}": Missing wattage_wp on panels or rated_power_kw on inverters.`,
              missingFields: ['wattage_wp', 'rated_power_kw'],
            });
          } else if (totalPanelW / totalInvW > maxRatio) {
            pushIssue({
              code: 'RULE_DC_AC_RATIO_EXCEEDED',
              ruleId: rule.id,
              ruleName: rule.name,
              severity,
              message:
                String(cfg.message || '').trim() ||
                `Rule "${rule.name}": DC/AC ratio (${(totalPanelW / totalInvW).toFixed(2)}) exceeds limit (${maxRatio}).`,
            });
          }
        }
        break;
      }

      case 'battery_inverter_voltage': {
        const requiredVoltage = parseRuleNumber(cfg, 'required_voltage_v');
        if (requiredVoltage !== null && batteries.length > 0) {
          for (const b of batteries) {
            const v = readNumSpec(b.product, ['voltage_v', 'battery_voltage_v']);
            if (v === null) {
              pushIssue({
                code: 'RULE_MISSING_BATTERY_VOLTAGE',
                ruleId: rule.id,
                ruleName: rule.name,
                severity: 'needs_info',
                message: `Rule "${rule.name}": Battery "${b.product.name}" is missing voltage_v.`,
                affectedProductIds: [b.product.id],
                missingFields: ['voltage_v'],
              });
            } else if (v !== requiredVoltage && requiredVoltage % v !== 0) {
              pushIssue({
                code: 'RULE_BATTERY_VOLTAGE_INVALID',
                ruleId: rule.id,
                ruleName: rule.name,
                severity,
                message:
                  String(cfg.message || '').trim() ||
                  `Rule "${rule.name}": Battery "${b.product.name}" (${v} V) does not match ${requiredVoltage} V requirement.`,
                affectedProductIds: [b.product.id],
              });
            }
          }
        }
        break;
      }

      case 'battery_inverter_chemistry': {
        const allowed = parseRuleStringList(cfg, 'allowed_chemistries');
        if (allowed.length > 0 && batteries.length > 0) {
          for (const b of batteries) {
            const chem = readStrSpec(b.product, ['chemistry', 'battery_chemistry']);
            if (!chem) {
              pushIssue({
                code: 'RULE_MISSING_BATTERY_CHEMISTRY',
                ruleId: rule.id,
                ruleName: rule.name,
                severity: 'needs_info',
                message: `Rule "${rule.name}": Battery "${b.product.name}" is missing chemistry specification.`,
                affectedProductIds: [b.product.id],
                missingFields: ['chemistry'],
              });
            } else if (!allowed.some((a) => chem.includes(a))) {
              pushIssue({
                code: 'RULE_BATTERY_CHEMISTRY_INVALID',
                ruleId: rule.id,
                ruleName: rule.name,
                severity,
                message:
                  String(cfg.message || '').trim() ||
                  `Rule "${rule.name}": Battery chemistry "${chem}" is not permitted (allowed: ${allowed.join(', ')}).`,
                affectedProductIds: [b.product.id],
              });
            }
          }
        }
        break;
      }

      case 'system_phase': {
        const allowedPhases = parseRuleStringList(cfg, 'allowed_phases');
        if (allowedPhases.length > 0) {
          for (const e of entries) {
            const phase = readStrSpec(e.product, ['phase']);
            if (phase && !allowedPhases.includes(phase)) {
              pushIssue({
                code: 'RULE_PHASE_INVALID',
                ruleId: rule.id,
                ruleName: rule.name,
                severity,
                message:
                  String(cfg.message || '').trim() ||
                  `Rule "${rule.name}": "${e.product.name}" phase "${phase}" is not in allowed phases (${allowedPhases.join(', ')}).`,
                affectedProductIds: [e.product.id],
              });
            }
          }
        }
        break;
      }

      case 'acdb_dcdb_rating': {
        const minKw = parseRuleNumber(cfg, 'min_rated_kw');
        const targetSlug = String(cfg.target_category_slug || '').toLowerCase();
        const boxes = targetSlug === 'dcdb' ? dcdbs : targetSlug === 'acdb' ? acdbs : [...acdbs, ...dcdbs];
        if (minKw !== null) {
          for (const box of boxes) {
            const boxKw = readNumSpec(box.product, ['rated_power_kw', 'max_kw', 'capacity_kw']);
            if (boxKw === null) {
              pushIssue({
                code: 'RULE_MISSING_BOX_RATING',
                ruleId: rule.id,
                ruleName: rule.name,
                severity: 'needs_info',
                message: `Rule "${rule.name}": Protection box "${box.product.name}" is missing rated_power_kw specification.`,
                affectedProductIds: [box.product.id],
                missingFields: ['rated_power_kw'],
              });
            } else if (boxKw < minKw) {
              pushIssue({
                code: 'RULE_BOX_RATING_LOW',
                ruleId: rule.id,
                ruleName: rule.name,
                severity,
                message:
                  String(cfg.message || '').trim() ||
                  `Rule "${rule.name}": "${box.product.name}" rating (${boxKw} kW) is below required ${minKw} kW.`,
                affectedProductIds: [box.product.id],
              });
            }
          }
        }
        break;
      }

      case 'cable_rating': {
        const minSqmm = parseRuleNumber(cfg, 'min_cross_section_sqmm');
        if (minSqmm !== null && cables.length > 0) {
          for (const cable of cables) {
            const sqmm = readNumSpec(cable.product, ['cross_section_sqmm', 'size_sqmm']);
            if (sqmm === null) {
              pushIssue({
                code: 'RULE_MISSING_CABLE_SPEC',
                ruleId: rule.id,
                ruleName: rule.name,
                severity: 'needs_info',
                message: `Rule "${rule.name}": Cable "${cable.product.name}" is missing cross_section_sqmm specification.`,
                affectedProductIds: [cable.product.id],
                missingFields: ['cross_section_sqmm'],
              });
            } else if (sqmm < minSqmm) {
              pushIssue({
                code: 'RULE_CABLE_UNDERSIZED',
                ruleId: rule.id,
                ruleName: rule.name,
                severity,
                message:
                  String(cfg.message || '').trim() ||
                  `Rule "${rule.name}": Cable "${cable.product.name}" (${sqmm} sq.mm) is below minimum ${minSqmm} sq.mm.`,
                affectedProductIds: [cable.product.id],
              });
            }
          }
        }
        break;
      }
    }
  }

  const status =
    issues.length > 0 ? 'incompatible' : missingInfo.length > 0 ? 'needs_info' : 'compatible';

  return {
    status,
    compatible: status === 'compatible',
    issues,
    warnings,
    missingInfo,
    checkedAt: new Date().toISOString(),
    evaluatedRuleCount,
  };
}
