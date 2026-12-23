<script setup lang="ts">
// Everything one attempt saved: error, flags, metrics and notes on top, then tabs for the
// screenshots (gallery, scroll sets as strips, marks), kept texts, the log, collector records,
// the video and the trace, with the review beside them and in view while they scroll (below
// on narrow screens). J and K step to the next and previous attempt of the run.
import { ArrowDown, ArrowLeft, ChevronLeft, ChevronRight, Columns2, MessageSquarePlus, Pencil, RotateCw } from "../icons";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { getJson, type Artifact, type Pack, type ResultDocument, type RunDetail } from "../api";
import { attemptOrder, attemptSteps, besideFile, cellOf, isMarkdown, logMarks, plainText, recordColumns, shotGroups, traceViewerUrl } from "../attempt";
import { clock, type TimelineStep } from "../timeline";
import { duration, fileSize, when } from "../format";
import { firstOwnFrame } from "../editor";
import { levelOf, type LogLine } from "../logview";
import { aroundStep, openFrames } from "../frames";
import { relativeTo, tildify } from "../paths";
import { href } from "../router";
import { useOutline, type OutlineItem } from "../outline";
import { loadSettings, settings } from "../settings";
import { toast } from "../toasts";
import { vTip } from "../tooltip";
import CodeView from "../components/CodeView.vue";
import DataTable from "../components/DataTable.vue";
import FileLink from "../components/FileLink.vue";
import FilmStrip from "../components/FilmStrip.vue";
import ImageDiff, { type DiffImage } from "../components/ImageDiff.vue";
import ImageViewer from "../components/ImageViewer.vue";
import LogViewer from "../components/LogViewer.vue";
import MarkdownView from "../components/MarkdownView.vue";
import ModalDialog from "../components/ModalDialog.vue";
import PageSkeleton from "../components/PageSkeleton.vue";
import ReviewPanel from "../components/ReviewPanel.vue";
import SelectMenu from "../components/SelectMenu.vue";
import SkeletonBlock from "../components/SkeletonBlock.vue";
import StatusChip from "../components/StatusChip.vue";
import TabBar from "../components/TabBar.vue";
import TimelineScrubber from "../components/TimelineScrubber.vue";
import VideoPlayer from "../components/VideoPlayer.vue";

const props = defineProps<{ runId: string; attemptId: string; line?: number | null }>();
/** Text files bigger than this open in a new tab instead of the code view. */
const TEXT_LIMIT = 2 * 1024 * 1024;

const doc = ref<ResultDocument | null>(null);
const run = ref<RunDetail | null>(null);
const error = ref<string | null>(null);

async function load() {
  error.value = null;
  const [d, r] = await Promise.all([getJson<ResultDocument>(`/api/v1/runs/${props.runId}/attempts/${props.attemptId}`), getJson<RunDetail>(`/api/v1/runs/${props.runId}`)]);
  if (!d.ok) {
    error.value = d.error.message;
    doc.value = null;
    return;
  }
  doc.value = d.data;
  if (r.ok) {
    run.value = r.data;
    void loadDescription(r.data.packId, d.data.test.id);
  }
}

// What the test says it does and what a good result looks like, from the pack (as it is now).
const description = ref<string | null>(null);
// A long description folds to four lines, so the failure and the steps under it stay near the top.
// "Show all" shows only when the fold actually hides text at this width.
const aboutText = ref<HTMLElement | null>(null);
const descriptionOpen = ref(false);
const descriptionCut = ref(false);
function measureDescription() {
  const el = aboutText.value;
  descriptionCut.value = !!el && !descriptionOpen.value && el.scrollHeight > el.clientHeight + 1;
}
const longDescription = computed(() => descriptionOpen.value || descriptionCut.value);
watch(description, async () => {
  descriptionOpen.value = false;
  await nextTick();
  measureDescription();
});
onMounted(() => window.addEventListener("resize", measureDescription));
onBeforeUnmount(() => window.removeEventListener("resize", measureDescription));
const testPack = ref<Pack | null>(null);
async function loadDescription(packId: string, testId: string) {
  const p = await getJson<Pack>(`/api/v1/packs/${packId}`);
  testPack.value = p.ok ? p.data : null;
  description.value = p.ok ? (p.data.tests.find((t) => t.id === testId)?.description ?? null) : null;
}

// "Edit this test" opens the pack's editor at the line the attempt went wrong on, else at the test.
const editLink = computed(() => {
  const p = testPack.value;
  const d = doc.value;
  if (!p || !d) return null;
  const frame = d.error?.stack ? firstOwnFrame(d.error.stack) : null;
  const rel = frame ? relativeTo(p.dir, frame.file) : null;
  if (frame && rel) return href({ name: "edit", id: p.id, file: rel, line: frame.line });
  const t = p.tests.find((x) => x.id === d.test.id);
  return t ? href({ name: "edit", id: p.id, file: t.file, line: t.line }) : null;
});

// Next and previous attempt of the run.
const order = computed(() => (run.value ? attemptOrder(run.value) : []));
const at = computed(() => order.value.indexOf(props.attemptId));
const prevId = computed(() => (at.value > 0 ? order.value[at.value - 1] : undefined));
const nextId = computed(() => (at.value >= 0 ? order.value[at.value + 1] : undefined));
const linkTo = (attemptId: string) => href({ name: "attempt", runId: props.runId, attemptId });

// Flags: robot problems (the harness couldn't do its job) apart from findings about the site.
const robot = computed(() => doc.value?.flags.filter((f) => f.kind === "robot") ?? []);
const findings = computed(() => doc.value?.flags.filter((f) => f.kind === "finding") ?? []);
const infos = computed(() => doc.value?.flags.filter((f) => f.kind === "info") ?? []);

// Tabs, shown only when there is something in them (the log always).
const artifacts = computed(() => doc.value?.artifacts ?? []);
const groups = computed(() => shotGroups(artifacts.value));
const images = computed(() => groups.value.flatMap((g) => g.shots));
const videos = computed(() => artifacts.value.filter((a) => a.kind === "video"));
// A video is encoded after its attempt: until then its row has size 0. Look again every few seconds.
const finishing = computed(() => videos.value.some((v) => v.size === 0));
let finishPoll: ReturnType<typeof setTimeout> | null = null;
watch(finishing, (on) => {
  if (finishPoll) clearTimeout(finishPoll);
  finishPoll = null;
  if (on) {
    const again = () => {
      finishPoll = setTimeout(() => void load().then(() => finishing.value && again()), 3000);
    };
    again();
  }
});
onBeforeUnmount(() => finishPoll && clearTimeout(finishPoll));
const trace = computed(() => artifacts.value.find((a) => a.kind === "trace") ?? null);
const collectors = computed(() => artifacts.value.filter((a) => a.kind === "collector"));
const files = computed(() => artifacts.value.filter((a) => !["shot", "mark", "video", "trace", "collector", "text"].includes(a.kind)));
const texts = computed(() => Object.entries(doc.value?.texts ?? {}));

type Tab = "shots" | "texts" | "log" | "collectors" | "files" | "video" | "trace";
const tab = ref<Tab>(props.line ? "log" : "shots");
const tabs = computed(() => {
  const t: { value: Tab; label: string; count?: number }[] = [];
  if (images.value.length) t.push({ value: "shots", label: "Shots", count: images.value.length });
  if (texts.value.length) t.push({ value: "texts", label: "Texts", count: texts.value.length });
  t.push({ value: "log", label: "Log", count: doc.value?.log.length ?? 0 });
  if (collectors.value.length) t.push({ value: "collectors", label: "Collectors", count: collectors.value.length });
  if (files.value.length) t.push({ value: "files", label: "Files", count: files.value.length });
  if (videos.value.length) t.push({ value: "video", label: "Video" });
  if (trace.value) t.push({ value: "trace", label: "Trace" });
  return t;
});
watch(tabs, (t) => {
  if (!t.some((x) => x.value === tab.value)) tab.value = t[0]?.value ?? "log";
});

// Steps on a timeline, in the Steps card and under each video. The playhead follows the video as
// it plays; picking a step or moving the playhead seeks the video, which starts about when the
// attempt does.
const steps = computed(() => (doc.value ? attemptSteps(doc.value) : []));
const marks = computed(() => (doc.value ? logMarks(doc.value) : []));
const span = computed(() => {
  const d = doc.value;
  if (!d) return 0;
  const end = d.durationMs ?? Math.max(0, ...steps.value.map((x) => x.end));
  return Math.max(end, ...steps.value.map((x) => x.end), 1);
});
// The video can run on past the attempt's last step (it stops when the page closes), so the
// timeline under it covers whichever is longer, or the playhead would run off its end.
const videoMs = ref(0);
const videoSpan = computed(() => Math.max(span.value, videoMs.value));
const playhead = ref(0);
const players = ref<InstanceType<typeof VideoPlayer>[]>([]);
function seekVideo(ms: number) {
  if (!videos.value.length) return;
  tab.value = "video";
  void nextTick(() => players.value[0]?.seekTo(ms / 1000));
}
function pickStep(s: TimelineStep) {
  playhead.value = s.start;
  seekVideo(s.start);
}
/** The playhead moved by hand: the video follows when it is showing. */
function scrub(ms: number) {
  playhead.value = ms;
  if (tab.value === "video") for (const p of players.value) p.seekTo(ms / 1000);
}
const stepLength = (s: TimelineStep) => duration(s.end - s.start);

// A step's before and after: stills from the video just before it starts and a moment after it
// ends, compared in the image diff.
const around = ref<{ step: TimelineStep; before: DiffImage | null; after: DiffImage | null; failed: boolean } | null>(null);
const aroundOpen = computed({
  get: () => around.value !== null,
  set: (v) => {
    if (!v) around.value = null;
  },
});
let aroundToken = 0;
async function showAround(s: TimelineStep) {
  const video = videos.value[0];
  if (!video) return;
  const mine = ++aroundToken;
  const at = aroundStep(s, Math.max(videoSpan.value, s.end + 1000));
  const state = { step: s, before: null, after: null, failed: false };
  around.value = state;
  try {
    const frames = await openFrames(video.url);
    try {
      const [b, a] = await Promise.all([frames.grab(at.before, undefined, "image/png"), frames.grab(at.after, undefined, "image/png")]);
      if (mine !== aroundToken || !around.value) return;
      around.value = {
        ...state,
        before: { url: b, label: "Before", note: `at ${clock(at.before, true)}` },
        after: { url: a, label: "After", note: `at ${clock(at.after, true)}` },
      };
    } finally {
      frames.close();
    }
  } catch {
    if (mine === aroundToken && around.value) around.value = { ...state, failed: true };
  }
}

// "Add to review": a shot or a step goes into the review note, ready for a word about it.
const review = ref<InstanceType<typeof ReviewPanel> | null>(null);
function reviewShot(image: { name: string; url: string }) {
  const file = decodeURIComponent(image.url.split("/").pop() ?? image.name);
  open.value = null;
  review.value?.addToNote(`Shot ${file}${image.name && !file.includes(image.name) ? ` (${image.name})` : ""}: `);
}
// On a narrow screen the review sits under everything; the header's Review button goes there.
const side = ref<HTMLElement | null>(null);
function toReview() {
  side.value?.scrollIntoView({ behavior: "smooth", block: "start" });
}
// "On this page": the cards, then each saved tab (picking one opens it), and Review when it
// sits under the rest (below 960 px) instead of beside it.
const reviewBelow = ref(false);
let narrow: MediaQueryList | undefined;
const onNarrow = () => (reviewBelow.value = !!narrow?.matches);
onMounted(() => {
  narrow = window.matchMedia?.("(max-width: 960px)");
  onNarrow();
  narrow?.addEventListener("change", onNarrow);
});
onBeforeUnmount(() => narrow?.removeEventListener("change", onNarrow));
useOutline("Parts of this attempt", () => {
  const d = doc.value;
  if (!d) return [];
  const out: OutlineItem[] = [];
  if (description.value) out.push({ id: "att-about", label: "About this test" });
  if (d.error) out.push({ id: "att-problem", label: d.error.kind === "assertion" ? "A check failed" : d.error.kind === "timeout" ? "Timed out" : d.error.kind === "stopped" ? "Stopped" : d.error.kind === "skipped" ? "Skipped" : "The problem" });
  if (d.flags.length || d.notes.length || Object.keys(d.metrics).length) out.push({ id: "att-summary", label: Object.keys(d.metrics).length && !d.flags.length && !d.notes.length ? "Metrics" : "Summary" });
  if (steps.value.length) out.push({ id: "att-steps", label: "Steps" });
  for (const t of tabs.value) out.push({ id: "att-saved", label: t.label, open: () => (tab.value = t.value), on: () => tab.value === t.value });
  if (reviewBelow.value) out.push({ id: "att-review", label: "Review" });
  return out;
});
function reviewStep(s: TimelineStep) {
  review.value?.addToNote(`Step ${s.label} at ${clock(s.start)}: `);
}

// Shots open in the image viewer; its list is every image in the order taken.
const open = ref<number | null>(null);
const openShot = (a: Artifact) => (open.value = images.value.indexOf(a));
const viewerImages = computed(() => images.value.map((a) => ({ url: a.url, name: a.name, note: a.kind === "mark" ? "mark" : a.set ? `scroll set ${a.set}` : undefined })));

// Log, filtered by level.
const logLines = computed<LogLine[]>(() => (doc.value?.log ?? []).map((l, i) => ({ key: i, n: i + 1, time: l.time, level: levelOf(l.level), message: l.message })));
const lineHref = (n: number) => href({ name: "attempt", runId: props.runId, attemptId: props.attemptId, line: n });
// A link to a log line opens the Log tab there.
watch(
  () => props.line,
  (n) => {
    if (n) tab.value = "log";
  },
);

// Collectors load their records when their tab opens.
const collectorPath = ref("");
const records = ref<unknown[] | null>(null);
const recordsError = ref<string | null>(null);
watch(collectors, (c) => (collectorPath.value = c[0]?.url ?? ""), { immediate: true });
watch([tab, collectorPath], async ([t, url]) => {
  if (t !== "collectors" || !url) return;
  records.value = null;
  recordsError.value = null;
  try {
    const res = await fetch(url);
    const data = (await res.json()) as unknown;
    if (collectorPath.value === url) records.value = Array.isArray(data) ? data : [data];
  } catch {
    recordsError.value = "The records couldn't be read.";
  }
});
const collectorOptions = computed(() => collectors.value.map((c) => ({ value: c.url, label: c.name })));
const recordRows = computed(() => (records.value ?? []).map((rec, i) => ({ i, rec: rec as Record<string, unknown> })));
const recordCols = computed(() =>
  recordColumns(records.value ?? []).map((k) => ({ key: k, label: k, sortable: true, value: (r: { rec: Record<string, unknown> }) => cellOf(r.rec?.[k]) })),
);

// Files the test or its collectors saved: text ones open in the code view. The file on show
// stays until the next one is read, so the panel never shrinks to "Loading…" in between: a page
// that got shorter for a moment lost its scroll position when another file was picked.
const filePath = ref("");
const shownText = ref<{ file: Artifact; text: string } | null>(null);
const fileError = ref<string | null>(null);
watch(files, (f) => (filePath.value = f.some((a) => a.url === filePath.value) ? filePath.value : (f[0]?.url ?? "")), { immediate: true });
const shownFile = computed(() => files.value.find((a) => a.url === filePath.value) ?? null);
const isText = (a: Artifact) => /^(text\/|application\/(json|xml|javascript))/.test(a.contentType);
const langOf = (a: Artifact) => (a.contentType.startsWith("application/json") ? "json" : "text");
watch([tab, filePath], async ([t, url]) => {
  fileError.value = null;
  const a = shownFile.value;
  if (t !== "files" || !url || !a || !isText(a)) {
    shownText.value = null;
    return;
  }
  if (a.size > TEXT_LIMIT) {
    shownText.value = null;
    fileError.value = `This file is ${fileSize(a.size)}, too big to show here.`;
    return;
  }
  try {
    const res = await fetch(url);
    const text = await res.text();
    if (filePath.value === url) shownText.value = { file: a, text };
  } catch {
    shownText.value = null;
    fileError.value = "The file couldn't be read.";
  }
});
const fileLoading = computed(() => !!shownFile.value && isText(shownFile.value) && !fileError.value && shownText.value?.file.url !== shownFile.value.url);
const fileOptions = computed(() => files.value.map((a) => ({ value: a.url, label: a.name })));
// Markdown files open rendered; Source shows the text in the code view.
const mdView = ref<"preview" | "source">("preview");
const mdTabs = [
  { value: "preview" as const, label: "Preview" },
  { value: "source" as const, label: "Source" },
];
const shownMd = computed(() => !!shownText.value && isMarkdown(shownText.value.file));
const beside = (target: string) => (shownText.value ? besideFile(shownText.value.file.url, target) : null);

const traceHref = computed(() => (trace.value ? traceViewerUrl(window.location.origin, trace.value.url) : ""));

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast("Copied", { tone: "ok", timeout: 2000 });
  } catch {
    toast("The browser didn't allow copying.", { tone: "warn" });
  }
}

function onKey(e: KeyboardEvent) {
  const t = e.target as HTMLElement;
  if (e.ctrlKey || e.metaKey || e.altKey || t.closest("input, textarea, [contenteditable], dialog[open], .vp")) return;
  if (e.key === "j" && nextId.value) window.location.hash = linkTo(nextId.value);
  else if (e.key === "k" && prevId.value) window.location.hash = linkTo(prevId.value);
}
onMounted(() => {
  void load();
  void loadSettings();
  window.addEventListener("keydown", onKey);
});
onBeforeUnmount(() => window.removeEventListener("keydown", onKey));
watch(
  () => props.attemptId,
  () => {
    open.value = null;
    void load();
  },
);
</script>

<template>
  <main class="page">
    <p class="crumb">
      <a :href="href({ name: 'run', id: runId })"><ArrowLeft :size="15" /><span class="cname">{{ run ? run.packName : "Run" }}</span> <span class="num">{{ runId }}</span></a>
      <button v-if="doc" type="button" class="btn small-btn jump" @click="toReview">Review<ArrowDown :size="15" /></button>
    </p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <template v-if="doc">
      <header class="page-head">
        <div class="title">
          <h1 class="display"><code>{{ doc.test.id }}</code> {{ doc.test.title !== doc.test.id ? doc.test.title : "" }}</h1>
          <p class="muted meta">
            <StatusChip :status="doc.status" :kind="doc.kind" />
            <span>attempt {{ doc.attempt.number }} of {{ doc.attempt.of }}</span>
            <span v-if="doc.attempt.try > 1">try {{ doc.attempt.try }}</span>
            <span v-if="doc.attempt.parentId">ran inside <a :href="linkTo(doc.attempt.parentId)">its parent</a></span>
            <span v-tip="when(doc.startedAt)">{{ duration(doc.durationMs) }}</span>
          </p>
        </div>
        <div class="stepper">
          <a v-tip="'Previous attempt (K)'" class="btn" :class="{ off: !prevId }" :href="prevId ? linkTo(prevId) : undefined" :aria-disabled="!prevId"><ChevronLeft :size="16" />Previous</a>
          <span v-if="at >= 0" class="muted small num">{{ at + 1 }} / {{ order.length }}</span>
          <a v-tip="'Next attempt (J)'" class="btn" :class="{ off: !nextId }" :href="nextId ? linkTo(nextId) : undefined" :aria-disabled="!nextId">Next<ChevronRight :size="16" /></a>
        </div>
      </header>

      <div class="body">
        <div class="col">
          <section v-if="description" id="att-about" class="card about" aria-labelledby="about-title">
            <h2 id="about-title">About this test</h2>
            <p id="about-text" ref="aboutText" class="about-text" :class="{ folded: !descriptionOpen }">{{ description }}</p>
            <button v-if="longDescription" class="btn more" :aria-expanded="descriptionOpen" aria-controls="about-text" @click="descriptionOpen = !descriptionOpen">
              {{ descriptionOpen ? "Show less" : "Show all" }}
            </button>
          </section>

          <section v-if="doc.error" id="att-problem" class="card problem" :class="{ calm: doc.error.kind === 'skipped' }" aria-labelledby="err-title">
            <h2 id="err-title">{{ doc.error.kind === "assertion" ? "A check failed" : doc.error.kind === "timeout" ? "Timed out" : doc.error.kind === "stopped" ? "Stopped" : doc.error.kind === "skipped" ? "Skipped" : "The harness couldn't go on" }}</h2>
            <pre class="msg">{{ plainText(doc.error.message) }}</pre>
            <p v-if="doc.error.stack && firstOwnFrame(doc.error.stack)" class="where small">
              In your code:
              <FileLink :file="firstOwnFrame(doc.error.stack)!.file" :label="tildify(firstOwnFrame(doc.error.stack)!.file, settings.home)" :line="firstOwnFrame(doc.error.stack)!.line" :column="firstOwnFrame(doc.error.stack)!.column" />
              <a v-if="editLink" class="editlink" :href="editLink"><Pencil :size="14" /> Edit this test</a>
            </p>
            <details v-if="doc.error.stack" class="stack">
              <summary>Stack</summary>
              <pre>{{ plainText(doc.error.stack) }}</pre>
            </details>
          </section>

          <section v-if="doc.flags.length || doc.notes.length || Object.keys(doc.metrics).length" id="att-summary" class="card summary" aria-label="Summary">
            <div v-if="robot.length" class="block">
              <h3>Robot problems</h3>
              <ul class="flags">
                <li v-for="f in robot" :key="f.name" class="robot"><code>{{ f.name }}</code><span v-if="f.detail" class="detail">{{ f.detail }}</span></li>
              </ul>
            </div>
            <div v-if="findings.length" class="block">
              <h3>Findings</h3>
              <ul class="flags">
                <li v-for="f in findings" :key="f.name" class="finding"><code>{{ f.name }}</code><span v-if="f.detail" class="detail">{{ f.detail }}</span></li>
              </ul>
            </div>
            <div v-if="infos.length" class="block">
              <h3>Info</h3>
              <ul class="flags">
                <li v-for="f in infos" :key="f.name"><code>{{ f.name }}</code><span v-if="f.detail" class="detail">{{ f.detail }}</span></li>
              </ul>
            </div>
            <div v-if="Object.keys(doc.metrics).length" class="block">
              <h3>Metrics</h3>
              <dl class="facts">
                <template v-for="(m, k) in doc.metrics" :key="k"><dt>{{ k }}</dt><dd class="num">{{ m.value }} {{ m.unit ?? "" }}</dd></template>
              </dl>
            </div>
            <div v-if="doc.notes.length" class="block">
              <h3>Notes</h3>
              <ul class="notes">
                <li v-for="(n, i) in doc.notes" :key="i">{{ n }}</li>
              </ul>
            </div>
          </section>

          <section v-if="steps.length" id="att-steps" class="card steps" aria-labelledby="steps-title">
            <h2 id="steps-title">Steps <span class="hint">{{ videos.length ? "Pick a step to see it in the video." : "" }}</span></h2>
            <TimelineScrubber :model-value="playhead" :steps="steps" :duration="span" :marks="marks" label="Attempt time" @update:model-value="scrub" @pick="pickStep" />
            <FilmStrip v-if="videos[0]" class="film" :src="videos[0].url" :duration="span" :playhead="playhead" :label="`Frames of ${videos[0].name}`" @seek="scrub" />
            <ol class="steplist">
              <li v-for="s in steps" :key="s.id">
                <button type="button" class="steprow" :class="{ on: playhead >= s.start && playhead < s.end }" @click="pickStep(s)">
                  <span class="num muted">{{ clock(s.start) }}</span>
                  <span class="st">{{ s.label }}</span>
                  <span class="num muted dur">{{ stepLength(s) }}</span>
                  <StatusChip v-if="s.status" :status="s.status" />
                  <span v-else aria-hidden="true" />
                </button>
                <button v-if="videos.length" v-tip="'Before and after'" type="button" class="ibtn" :aria-label="`Show the page before and after step ${s.label}`" @click="showAround(s)">
                  <Columns2 :size="15" />
                </button>
                <button v-tip="'Add to review note'" type="button" class="ibtn" :aria-label="`Add step ${s.label} to the review note`" @click="reviewStep(s)">
                  <MessageSquarePlus :size="15" />
                </button>
              </li>
            </ol>
          </section>

          <section id="att-saved" class="card tabs-card">
            <TabBar v-model="tab" :tabs="tabs" id-prefix="att" label="What the attempt saved" />

            <div v-if="tab === 'shots'" id="att-panel-shots" role="tabpanel" aria-labelledby="att-tab-shots" class="panel">
              <template v-for="(g, gi) in groups" :key="gi">
                <div v-if="g.set === null" class="gallery">
                  <button v-for="a in g.shots" :key="a.url" type="button" class="thumb" :class="{ mark: a.kind === 'mark' }" @click="openShot(a)">
                    <img :src="a.url" :alt="a.name" loading="lazy" />
                    <span class="cap"><span v-if="a.kind === 'mark'" class="tag">mark</span>{{ a.name }}</span>
                  </button>
                </div>
                <figure v-else class="strip">
                  <figcaption><strong>{{ g.set }}</strong> <span class="muted small">scroll set · {{ g.shots.length }} {{ g.shots.length === 1 ? "shot" : "shots" }}</span></figcaption>
                  <div class="strip-body">
                    <button v-for="a in g.shots" :key="a.url" v-tip="a.name" type="button" class="strip-shot" @click="openShot(a)">
                      <img :src="a.url" :alt="a.name" loading="lazy" />
                    </button>
                  </div>
                </figure>
              </template>
            </div>

            <div v-else-if="tab === 'texts'" id="att-panel-texts" role="tabpanel" aria-labelledby="att-tab-texts" class="panel texts">
              <article v-for="[name, text] in texts" :key="name" class="text">
                <header>
                  <h3>{{ name }}</h3>
                  <span class="muted small">{{ text.length }} characters</span>
                  <button class="btn small-btn" type="button" @click="copy(text)">Copy</button>
                </header>
                <pre>{{ text }}</pre>
              </article>
            </div>

            <div v-else-if="tab === 'log'" id="att-panel-log" role="tabpanel" aria-labelledby="att-tab-log" class="panel">
              <LogViewer :lines="logLines" :label="`Log of ${doc.test.id}`" :line-href="lineHref" :focus-line="line ?? null" />
            </div>

            <div v-else-if="tab === 'collectors'" id="att-panel-collectors" role="tabpanel" aria-labelledby="att-tab-collectors" class="panel">
              <div v-if="collectors.length > 1" class="filters">
                <label for="att-collector" class="sr-only">Collector</label>
                <SelectMenu id="att-collector" v-model="collectorPath" :options="collectorOptions" />
              </div>
              <p v-if="recordsError" class="error">{{ recordsError }}</p>
              <DataTable
                v-else
                :columns="recordCols"
                :rows="recordRows"
                :row-key="(r) => r.i"
                :label="collectors.find((c) => c.url === collectorPath)?.name ?? 'Records'"
                height="480px"
                :loading="records === null"
              >
                <template #empty>No records.</template>
              </DataTable>
              <p class="muted small"><a :href="collectorPath" target="_blank" rel="noopener">Open the JSON</a></p>
            </div>

            <div v-else-if="tab === 'files'" id="att-panel-files" role="tabpanel" aria-labelledby="att-tab-files" class="panel">
              <div class="file-bar">
                <label for="att-file" class="sr-only">File</label>
                <SelectMenu id="att-file" v-model="filePath" :options="fileOptions" />
                <span v-if="shownFile" class="muted small">{{ fileSize(shownFile.size) }}</span>
                <a v-if="shownFile" class="btn small-btn" :href="shownFile.url" target="_blank" rel="noopener">Open</a>
                <button v-if="shownText && !fileLoading" class="btn small-btn" type="button" @click="copy(shownText.text)">Copy</button>
                <span v-if="fileLoading" class="muted small" role="status">Loading…</span>
                <TabBar v-if="shownMd" v-model="mdView" :tabs="mdTabs" id-prefix="att-md" label="Show the file as" class="md-tabs" />
              </div>
              <p v-if="fileError" class="muted">{{ fileError }}</p>
              <div v-else-if="shownText && shownMd && mdView === 'preview'" id="att-md-panel-preview" role="tabpanel" aria-labelledby="att-md-tab-preview" class="md-file" :class="{ stale: fileLoading }" tabindex="0">
                <MarkdownView :source="shownText.text" :label="`Preview of ${shownText.file.name}`" id-prefix="att-md-" :resolve-link="beside" :resolve-image="beside" />
              </div>
              <div v-else-if="shownText" :class="{ stale: fileLoading }" v-bind="shownMd ? { id: 'att-md-panel-source', role: 'tabpanel', 'aria-labelledby': 'att-md-tab-source' } : {}">
                <CodeView :code="shownText.text" :lang="langOf(shownText.file)" :label="shownText.file.name" max-height="560px" wrap />
              </div>
              <p v-else-if="shownFile && !isText(shownFile)" class="muted">This file isn't text. Open it to see it.</p>
              <p v-else-if="shownFile" class="muted">Loading…</p>
            </div>

            <div v-else-if="tab === 'video'" id="att-panel-video" role="tabpanel" aria-labelledby="att-tab-video" class="panel videos">
              <div v-for="v in videos" :key="v.url" class="video">
                <div v-if="v.size === 0" class="finishing" role="status">
                  <RotateCw :size="18" class="spin" />
                  <span><strong>Finishing this video…</strong> It was recorded frame by frame and is being encoded now. It shows here when it's done.</span>
                </div>
                <VideoPlayer
                  v-else ref="players" :src="v.url" :label="v.name" @time="(sec) => (playhead = sec * 1000)" @duration="(sec) => (videoMs = Math.round(sec * 1000))"
                >
                  <TimelineScrubber
                    v-if="steps.length"
                    class="vtimeline"
                    :model-value="playhead"
                    :steps="steps"
                    :duration="videoSpan"
                    :marks="marks"
                    :label="`Steps in ${v.name}`"
                    @update:model-value="scrub"
                    @pick="pickStep"
                  />
                </VideoPlayer>
                <p v-if="v.size > 0" class="muted small">{{ v.name }} · {{ fileSize(v.size) }} · <a :href="v.url" download>Download</a></p>
              </div>
            </div>

            <div v-else-if="tab === 'trace' && trace" id="att-panel-trace" role="tabpanel" aria-labelledby="att-tab-trace" class="panel trace">
              <p>
                The trace holds every action of this attempt with the page before and after it, the call log, console and network. It opens in Playwright's trace viewer, served by
                Watchwright, in a new tab.
              </p>
              <p class="actions">
                <a class="btn primary" :href="traceHref" target="_blank" rel="noopener">Open in the trace viewer</a>
                <a class="btn" :href="trace.url" download>Download trace.zip</a>
                <span class="muted small">{{ fileSize(trace.size) }}</span>
              </p>
            </div>
          </section>
        </div>
        <div id="att-review" ref="side" class="side">
          <ReviewPanel ref="review" :run-id="runId" :attempt-id="attemptId" />
        </div>
      </div>

      <ImageViewer v-model="open" :images="viewerImages" :label="`Shots of ${doc.test.id}`">
        <template #actions="{ image }">
          <button v-tip="'Add to review note'" type="button" class="ib" aria-label="Add to review note" @click="reviewShot(image)">
            <MessageSquarePlus :size="17" />
          </button>
        </template>
      </ImageViewer>

      <ModalDialog v-model="aroundOpen" :heading="around ? `Step ${around.step.label}` : 'Step'" width="min(1180px, 96vw)">
        <template v-if="around">
          <ImageDiff v-if="around.before && around.after" :before="around.before" :after="around.after" />
          <p v-else-if="around.failed" class="muted">The video's frames couldn't be read.</p>
          <SkeletonBlock v-else shape="block" height="320px" />
        </template>
        <template #actions>
          <button type="button" class="btn" @click="aroundOpen = false">Close</button>
        </template>
      </ModalDialog>
    </template>
    <PageSkeleton v-else-if="!error" label="Loading the attempt" :cards="2" />
  </main>
</template>

<style scoped>
.editlink {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: var(--space-3);
}
.page {
  max-width: 1440px;
}
.crumb .num {
  color: var(--muted);
}
/* A long pack name stays on one line, cut off, instead of stacking up beside Review. */
.crumb a {
  min-width: 0;
  max-width: 100%;
}
.cname {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.title h1 {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-2);
}
.meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-3);
  margin: var(--space-2) 0 0;
}
.stepper {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.stepper .num {
  white-space: nowrap;
}
.btn.off {
  opacity: 0.45;
  pointer-events: none;
}
.problem {
  border-color: color-mix(in srgb, var(--bad) 45%, var(--line));
}
.problem h2 {
  color: var(--bad);
}
.problem.calm {
  border-color: var(--line);
}
.problem.calm h2 {
  color: var(--muted);
}
.msg,
.stack pre {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-family: var(--font-mono);
  font-size: 13px;
}
.stack {
  margin-top: var(--space-2);
}
.where {
  margin: var(--space-2) 0 0;
  color: var(--muted);
}
.stack summary {
  cursor: pointer;
  color: var(--muted);
}
.stack pre {
  margin-top: var(--space-2);
  max-height: 300px;
  overflow: auto;
  color: var(--muted);
}
.summary {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: var(--space-4);
}
.block h3 {
  margin: 0 0 var(--space-2);
  font-size: 13px;
  color: var(--muted);
  font-weight: 600;
}
.flags,
.notes {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: var(--space-1);
}
.flags .detail {
  margin-left: var(--space-2);
}
.flags li {
  padding-left: var(--space-3);
  border-left: 3px solid var(--line-strong);
}
.flags li.robot {
  border-color: var(--warn);
}
.flags li.finding {
  border-color: var(--bad);
}
.facts {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 2px var(--space-4);
  margin: 0;
}
.facts dt {
  color: var(--muted);
}
.facts dd {
  margin: 0;
}
.body {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: var(--space-4);
  align-items: start;
}
.col {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-4);
}
/* The review stays in view beside the steps and shots while they scroll (below the top bar). */
.side {
  position: sticky;
  top: calc(56px + var(--space-4));
  max-height: calc(100vh - 56px - 2 * var(--space-4));
  overflow-y: auto;
  border-radius: var(--radius);
  scroll-margin-top: calc(56px + var(--space-4));
}
.jump {
  display: none;
}
.steps {
  display: grid;
  gap: var(--space-3);
}
.steplist {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 2px;
  max-height: 240px;
  overflow-y: auto;
}
.ibtn {
  display: grid;
  place-items: center;
  flex: none;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: var(--radius);
  background: none;
  color: var(--muted);
  cursor: pointer;
}
.ibtn:hover {
  background: var(--raised);
  color: var(--text);
}
.steplist li {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}
.steprow {
  display: grid;
  grid-template-columns: 52px 1fr auto auto;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  padding: 4px var(--space-2);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
@media (max-width: 600px) {
  .steprow {
    grid-template-columns: 44px 1fr auto;
    gap: var(--space-2);
  }
  .steprow .dur {
    display: none;
  }
}
.steprow:hover,
.steprow.on {
  background: var(--raised);
}
.st {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tabs-card {
  padding-top: var(--space-2);
}
@media (max-width: 960px) {
  .body {
    grid-template-columns: minmax(0, 1fr);
  }
  .side {
    position: static;
    max-height: none;
    overflow: visible;
  }
  .crumb {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .jump {
    display: inline-flex;
  }
}
.panel {
  padding-top: var(--space-4);
  display: grid;
  gap: var(--space-4);
}
.gallery {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: var(--space-3);
}
.thumb {
  display: grid;
  gap: var(--space-1);
  padding: 0;
  border: 0;
  background: none;
  color: var(--muted);
  text-align: left;
  cursor: zoom-in;
}
.thumb img {
  width: 100%;
  aspect-ratio: 16 / 10;
  object-fit: cover;
  object-position: top center;
  border: var(--border-width) solid var(--line);
  border-radius: var(--radius);
  background: var(--raised);
}
.thumb:hover img {
  border-color: var(--accent);
}
.thumb.mark img {
  border-color: var(--warn);
}
.cap {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
}
.tag {
  margin-right: 6px;
  padding: 0 6px;
  border-radius: var(--radius-chip);
  background: color-mix(in srgb, var(--warn) 18%, transparent);
  color: var(--text);
  font-size: 11px;
}
.strip {
  margin: 0;
  display: grid;
  gap: var(--space-2);
}
.strip-body {
  display: grid;
  max-width: 720px;
  max-height: 70vh;
  overflow-y: auto;
  border: var(--border-width) solid var(--line);
  border-radius: var(--radius);
  background: var(--raised);
}
.strip-shot {
  display: block;
  padding: 0;
  border: 0;
  border-bottom: 1px dashed var(--line-strong);
  background: none;
  cursor: zoom-in;
}
.strip-shot:last-child {
  border-bottom: 0;
}
.strip-shot img {
  display: block;
  width: 100%;
}
.texts {
  gap: var(--space-3);
}
.text header {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-bottom: var(--space-2);
}
.text h3 {
  margin: 0;
  font-size: 14px;
}
.small-btn {
  margin-left: auto;
  padding: 2px 10px;
  font-size: 13px;
}
.text pre {
  margin: 0;
  padding: var(--space-3);
  max-height: 360px;
  overflow: auto;
  border-radius: var(--radius);
  background: var(--raised);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-family: var(--font-mono);
  font-size: 13px;
}
.filters {
  display: flex;
  gap: var(--space-2);
}
.filters > :not(label) {
  width: 220px;
}
.steps h2 {
  margin: 0;
  font-size: 13px;
  color: var(--muted);
}
.steps .hint {
  font-weight: normal;
  margin-left: var(--space-2);
}
.about h2 {
  margin: 0 0 var(--space-2);
  font-size: 13px;
  color: var(--muted);
}
.about-text {
  margin: 0;
  max-width: 90ch;
  white-space: pre-line;
}
.about-text.folded {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 4;
  line-clamp: 4;
  overflow: hidden;
}
.about .more {
  margin-top: var(--space-2);
}
.file-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}
.file-bar > :nth-child(2) {
  width: min(420px, 100%);
}
.file-bar .small-btn {
  margin-left: 0;
}
.file-bar .md-tabs {
  margin-left: auto;
}
.stale {
  opacity: 0.6;
}
.md-file {
  max-height: 560px;
  overflow: auto;
  padding: var(--space-3) var(--space-4);
  border: var(--border-width) solid var(--line);
  border-radius: var(--radius);
  background: var(--surface);
}
.videos {
  max-width: 960px;
}
.video p {
  margin: var(--space-1) 0 0;
}
.finishing {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-6) var(--space-4);
  border: var(--border-width) dashed var(--line);
  border-radius: var(--radius);
  background: var(--surface);
  color: var(--muted);
  aspect-ratio: 16 / 9;
  justify-content: center;
  text-align: left;
}
.finishing strong {
  color: var(--text);
}
.spin {
  flex: none;
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .spin {
    animation: none;
  }
}
.trace p {
  margin: 0;
  max-width: 68ch;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
@media (max-width: 640px) {
  .stepper {
    width: 100%;
    justify-content: space-between;
  }
  .gallery {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .filters > :not(label) {
    width: 100%;
  }
}
</style>
