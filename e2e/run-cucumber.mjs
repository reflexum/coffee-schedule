import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Dry runs allow undefined steps and regular runs allow skipped steps. Both are failures here.
const dryRun = process.argv.includes('--dry-run');
const directory = mkdtempSync(join(tmpdir(), 'coffee-steps-'));
try {
  const report = join(directory, 'messages.ndjson');
  const args = ['--format', 'message:' + report];
  if (dryRun) args.push('--dry-run');
  const run = spawnSync('node_modules/.bin/cucumber-js', args, { stdio: 'inherit' });
  if (run.status !== 0) throw new Error('Проверка Cucumber завершилась с ошибкой.');
  const messages = readFileSync(report, 'utf8').trim().split('\n').map(line => JSON.parse(line));
  const scenarios = messages.flatMap(m => m.testCase ? [m.testCase] : []);
  if (!scenarios.length) throw new Error('Не найдено ни одного сценария.');
  const steps = new Map(messages.flatMap(m => (m.pickle?.steps ?? []).map(s => [s.id, s.text])));
  const results = new Map(messages.flatMap(m => m.testStepFinished
    ? [[m.testStepFinished.testStepId, m.testStepFinished.testStepResult.status]] : []));
  for (const scenario of scenarios) {
    const actions = scenario.testSteps.filter(step => step.pickleStepId);
    if (!actions.length) throw new Error('В сценарии отсутствуют шаги.');
    for (const step of actions) {
      if (!dryRun && results.get(step.id) !== 'PASSED') throw new Error('Шаг не выполнен: ' + steps.get(step.pickleStepId));
      if (step.stepDefinitionIds?.length !== 1) throw new Error('Шаг должен иметь ровно одно определение: ' + steps.get(step.pickleStepId));
    }
  }
} finally {
  rmSync(directory, { recursive: true, force: true });
}
