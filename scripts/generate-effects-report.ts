import fs from 'node:fs';
import path from 'node:path';
import {
  runAllEffectsValidation,
  formatValidationReportMarkdown,
} from '../src/services/effects/EffectValidationService.ts';

const report = runAllEffectsValidation();
const md = formatValidationReportMarkdown(report);

const mdPath = path.resolve('VIBEVERSE_EFFECTS_VALIDATION_REPORT.md');
const jsonDir = path.resolve('build-artifacts/reports');
const jsonPath = path.join(jsonDir, 'effects-validation.json');

fs.mkdirSync(jsonDir, { recursive: true });
fs.writeFileSync(mdPath, md, 'utf8');
fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf8');

console.log(
  `Generated validation report: ${report.totalCatalogEffects} items | ${report.liveFiltersCount} filters | ${report.liveARLensesCount} AR lenses | ${report.liveVideoFxCount} video FX | passed=${report.passedCount} failed=${report.failedCount}`
);
console.log(`Markdown: ${mdPath}`);
console.log(`JSON:     ${jsonPath}`);
