<script setup lang="ts">
// A pack's dashboard on its page: the tiles the pack's `dashboard:` block sets (or the default),
// over a range of runs the person can change, with the pack's filters (a param value that applies
// to every tile) in one row above. Four columns wide, two on a narrow screen, one on a phone.
// A pack with several dashboards the person may see gets a row to switch between them; the last
// one picked is kept per pack in the browser (docs/plans/audience-dashboards.md, section 7).
import { computed, ref, watch } from "vue";
import { getJson } from "../api";
import { filterQuery, type DashboardReply } from "../dashboard";
import { ago, when } from "../format";
import { vTip } from "../tooltip";
import SelectMenu from "./SelectMenu.vue";
import SkeletonBlock from "./SkeletonBlock.vue";
import DashboardEditor from "./DashboardEditor.vue";
import { can } from "../session";
import { Globe, LayoutDashboard, Lock, Plus } from "../icons";
import { audienceLabel } from "../dashedit";
import NewDashboardDialog from "./NewDashboardDialog.vue";
import SegmentedControl, { type Segment } from "./SegmentedControl.vue";
import TileGroups from "./TileGroups.vue";

const props = defineProps<{
  packId: string;
  /** The pack's latest run ids, newest first (for the links tile). */
  latestRuns: readonly string[];
  /** Bumped by the page when runs change, to load the numbers again. */
  stamp: number;
  /** The heading; the runs list names the pack in it. */
  heading?: string;
}>();

const reply = ref<DashboardReply | null>(null);
const customizing = ref(false);
// With login off a change is kept with the client that made it, which isn't a person's name.
const CLIENTS = ["web", "api", "cli", "mcp"];
const error = ref<string | null>(null);
const range = ref("");
const picked = ref<Record<string, string>>({});
const making = ref(false);

const BOARD_KEY = (id: string) => `watchwright.dashboard.${id}`;
const storage = () => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};
/** The dashboard on show: the one picked, else the one kept for the pack, else the first. */
const board = ref(storage()?.getItem(BOARD_KEY(props.packId)) ?? "");
function pickBoard(name: string) {
  board.value = name;
  storage()?.setItem(BOARD_KEY(props.packId), name);
}
const segments = computed<Segment[]>(() =>
  (reply.value?.boards ?? []).map((b) => ({
    value: b.name,
    label: b.name,
    ...(b.isPublic ? { icon: Globe, tip: "Public: the status page and shared runs show it" } : b.audience === "user" || b.audience === "admin" ? { icon: Lock, tip: `For ${audienceLabel(b.audience).toLowerCase()}` } : {}),
  })),
);
const shown = computed({ get: () => reply.value?.name ?? "", set: (v: string) => pickBoard(v) });

const rangeOptions = computed(() => {
  const own = reply.value?.dashboard;
  const base = own?.days ? `Last ${own.days} days` : `Last ${own?.runs ?? 20} runs`;
  return [
    { value: "", label: `${base} (the dashboard's)` },
    { value: "runs=10", label: "Last 10 runs" },
    { value: "runs=50", label: "Last 50 runs" },
    { value: "runs=200", label: "Last 200 runs" },
    { value: "days=7", label: "Last 7 days" },
    { value: "days=30", label: "Last 30 days" },
  ];
});

let seq = 0;
async function load() {
  const n = ++seq;
  const q = new URLSearchParams();
  if (range.value) {
    const [k, v] = range.value.split("=");
    q.set(k!, v!);
  }
  const f = filterQuery(picked.value);
  if (f) q.set("filter", f);
  if (board.value) q.set("name", board.value);
  const res = await getJson<DashboardReply>(`/api/v1/packs/${props.packId}/dashboard${q.size ? `?${q}` : ""}`);
  if (n !== seq) return;
  // A dashboard kept from before that is gone (or not for this person): show the first one.
  if (!res.ok && res.error.code === "not_found" && board.value) {
    board.value = "";
    storage()?.removeItem(BOARD_KEY(props.packId));
    return void (await load());
  }
  if (!res.ok) return void (error.value = res.error.message);
  error.value = null;
  reply.value = res.data;
}
watch(() => [props.packId, props.stamp], () => void load(), { immediate: true });
watch(
  () => props.packId,
  (id) => {
    range.value = "";
    picked.value = {};
    board.value = storage()?.getItem(BOARD_KEY(id)) ?? "";
  },
);
watch([range, picked, board], () => void load(), { deep: true });
function made(r: DashboardReply) {
  pickBoard(r.name);
  customizing.value = true;
}

const filterOptions = (f: DashboardReply["filters"][number]) => [{ value: "", label: `Any ${f.name}` }, ...f.values.map((v) => ({ value: v, label: v }))];
const setFilter = (name: string, v: string) => (picked.value = { ...picked.value, [name]: v });
const rangeText = computed(() => {
  const r = reply.value?.range;
  if (!r) return "";
  return r.count === 0 ? "No runs in range" : `${r.count} ${r.count === 1 ? "run" : "runs"}`;
});
</script>

<template>
  <section class="pack-dashboard" aria-labelledby="pd-title" :aria-busy="!reply && !error">
    <div class="pd-head">
      <h2 id="pd-title" class="display">{{ heading ?? (reply && reply.boards.length > 1 ? "Dashboards" : "Dashboard") }}</h2>
      <span v-if="reply" class="muted small">
        <span v-if="reply.range.from" v-tip="`${when(reply.range.from)} to ${when(reply.range.to)}`">{{ rangeText }}, since {{ ago(reply.range.from) }}</span>
        <span v-else>{{ rangeText }}</span>
        <template v-if="reply.origin === 'made'"> · made on this page{{ reply.updatedBy && !CLIENTS.includes(reply.updatedBy) ? ` by ${reply.updatedBy}` : "" }}</template>
        <template v-else-if="reply.source === 'override'"> · changed on this page{{ reply.updatedBy && !CLIENTS.includes(reply.updatedBy) ? ` by ${reply.updatedBy}` : "" }}</template>
        <template v-else-if="reply.source === 'default'"> · the default; a pack sets its own with <code>dashboard:</code></template>
      </span>
      <div class="pd-filters">
        <template v-for="f in reply?.filters ?? []" :key="f.name">
          <label class="sr-only" :for="`pd-f-${f.name}`">{{ f.name }}</label>
          <SelectMenu :id="`pd-f-${f.name}`" :model-value="picked[f.name] ?? ''" :options="filterOptions(f)" @update:model-value="(v: string) => setFilter(f.name, v)" />
        </template>
        <label class="sr-only" for="pd-range">Runs to show</label>
        <SelectMenu id="pd-range" v-model="range" :options="rangeOptions" />
        <button v-if="reply && can('user')" type="button" class="btn" @click="customizing = true"><LayoutDashboard :size="15" /> Customize</button>
        <button v-if="reply && can('user') && reply.boards.length < 10" v-tip="'Make another dashboard for this pack'" type="button" class="btn icon" aria-label="New dashboard" @click="making = true"><Plus :size="15" /></button>
      </div>
    </div>
    <SegmentedControl v-if="reply && reply.boards.length > 1" v-model="shown" class="pd-boards" :options="segments" label="Dashboards" />
    <p v-if="error" class="error small" role="alert">{{ error }}</p>
    <div v-else-if="!reply" class="pd-grid">
      <SkeletonBlock v-for="i in 3" :key="i" class="sk" shape="block" height="140px" />
    </div>
    <TileGroups v-else :groups="reply.groups" :pack-id="packId" :latest-runs="latestRuns" />
    <DashboardEditor v-if="reply" v-model="customizing" :pack-id="packId" :reply="reply" @saved="(name?: string) => (name !== undefined ? pickBoard(name) : load())" />
    <NewDashboardDialog v-if="reply" v-model="making" :pack-id="packId" :boards="reply.boards" :current="reply.name" @made="made" />
  </section>
</template>

<style scoped>
.pack-dashboard {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
}
.pd-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-2) var(--space-3);
}
.pd-head h2 {
  margin: 0;
}
.pd-boards {
  justify-self: start;
}
.pd-filters {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-left: auto;
}
.pd-filters .sel {
  width: auto;
  min-width: 14rem;
}
.pd-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
}
.sk {
  grid-column: span 2;
}
p {
  margin: 0;
}
@media (max-width: 1000px) {
  .pd-grid {
    --cols: 2;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 640px) {
  .pd-grid {
    --cols: 1;
    grid-template-columns: minmax(0, 1fr);
  }
  .sk {
    grid-column: span 1;
  }
  .pd-filters {
    width: 100%;
    margin-left: 0;
  }
  .pd-filters .sel {
    flex: 1 1 100%;
  }
}
</style>
