import {readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

import {urashima3Directory} from './urashima-packages.ts';
import {deriveMyUrashimaSource} from './build-my-urashima.ts';
import {planStoryDate, type StoryDatePlan} from './story-date.ts';
import {updateMyUrashimaArtifacts} from './update-my-urashima-artifacts.ts';
import {updateUrashimaArtifactsLock} from './update-urashima-artifacts-lock.ts';
import type {ArtifactsLock} from './story-config.ts';

const projectRoot = fileURLToPath(new URL('../', import.meta.url));
const urashimaDirectory = urashima3Directory;
const myUrashimaDirectory = path.join(projectRoot, 'stories/my-urashima');

export interface StoryDatePlans {
  myUrashima: StoryDatePlan;
  urashima: StoryDatePlan;
}

export interface RefreshResult {
  plan: StoryDatePlans;
  refreshed: {myUrashima: boolean; urashima: boolean};
}

async function readJson(filePath: string): Promise<ArtifactsLock> {
  return JSON.parse(await readFile(filePath, 'utf8')) as ArtifactsLock;
}

async function prepareUrashimaStoryDate(clock: Date): Promise<StoryDatePlan> {
  const sourcePath = path.join(urashimaDirectory, 'source.txt');
  const [source, urashimaLock] = await Promise.all([
    readFile(sourcePath, 'utf8'),
    readJson(path.join(urashimaDirectory, 'artifacts.lock.json')),
  ]);
  const urashima = planStoryDate(source, urashimaLock.storyDate, clock);
  if (urashima.scriptChanged) {
    await writeFile(sourcePath, urashima.script, 'utf8');
  }
  return urashima;
}

export async function refreshUrashimaArtifacts(): Promise<void> {
  const plan = await prepareUrashimaStoryDate(new Date());
  if (plan.contentChanged || plan.scriptChanged) await updateUrashimaArtifactsLock();
}

export async function prepareStoryDates({
  clock = new Date(),
}: {clock?: Date} = {}): Promise<StoryDatePlans> {
  const myUrashimaLock = await readJson(path.join(myUrashimaDirectory, 'artifacts.lock.json'));
  const urashima = await prepareUrashimaStoryDate(clock);
  const derivedSource = await deriveMyUrashimaSource();
  const myUrashima = planStoryDate(derivedSource, myUrashimaLock.storyDate, clock);
  return {myUrashima, urashima};
}

export async function refreshChangedStoryArtifacts({
  clock = new Date(),
  forceMyUrashima = false,
  forceUrashima = false,
}: {clock?: Date; forceMyUrashima?: boolean; forceUrashima?: boolean} = {}): Promise<RefreshResult> {
  const plan = await prepareStoryDates({clock});
  const refreshUrashima =
    forceUrashima || plan.urashima.contentChanged || plan.urashima.scriptChanged;
  const refreshMyUrashima =
    forceMyUrashima ||
    refreshUrashima ||
    plan.myUrashima.contentChanged ||
    plan.myUrashima.scriptChanged;

  if (refreshUrashima) {
    await updateUrashimaArtifactsLock();
  }
  if (refreshMyUrashima) {
    await updateMyUrashimaArtifacts({scriptDate: plan.myUrashima.date});
  }
  return {plan, refreshed: {myUrashima: refreshMyUrashima, urashima: refreshUrashima}};
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await refreshChangedStoryArtifacts({
    forceMyUrashima: process.argv.includes('--force-my'),
    forceUrashima: process.argv.includes('--force'),
  });
}
