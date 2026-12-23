<script setup lang="ts">
// New dashboard: a name, who sees it, and what it starts from (empty, the default, or a copy of
// one of the pack's dashboards). Made on the server (POST /packs/:id/dashboards); the page then
// shows it and opens Customize on it.
import { computed, ref, useId, watch } from "vue";
import { sendJson } from "../api";
import type { Audience, DashboardBoard, DashboardReply } from "../dashboard";
import { AUDIENCES, audienceRefusal } from "../dashedit";
import { can } from "../session";
import ModalDialog from "./ModalDialog.vue";
import SelectMenu from "./SelectMenu.vue";
import TextField from "./TextField.vue";

const props = defineProps<{ packId: string; boards: readonly DashboardBoard[]; current: string }>();
const open = defineModel<boolean>({ default: false });
const emit = defineEmits<{ made: [reply: DashboardReply] }>();
const id = useId();

const name = ref("");
const audience = ref<Audience>("viewer");
const from = ref("empty");
const saving = ref(false);
const problem = ref<string | null>(null);

watch(open, (o) => {
  if (!o) return;
  name.value = "";
  audience.value = "viewer";
  from.value = props.current ? `copy:${props.current}` : "empty";
  problem.value = null;
});

const audienceOptions = computed(() => AUDIENCES.filter((a) => audienceRefusal(a.value, can) === null).map((a) => ({ value: a.value, label: a.label })));
const about = computed(() => AUDIENCES.find((a) => a.value === audience.value)!.about);
const closed = computed(() => AUDIENCES.filter((a) => audienceRefusal(a.value, can) !== null));
const fromOptions = computed(() => [
  { value: "empty", label: "Empty" },
  { value: "default", label: "The default: outcomes, run times, failures" },
  ...props.boards.map((b) => ({ value: `copy:${b.name}`, label: `A copy of ${b.name}` })),
]);
const taken = computed(() => props.boards.some((b) => b.name.trim().toLowerCase() === name.value.trim().toLowerCase()));
const ok = computed(() => name.value.trim() !== "" && name.value.trim().length <= 40 && !taken.value);

async function make() {
  if (!ok.value) return;
  saving.value = true;
  problem.value = null;
  const res = await sendJson<DashboardReply>(`/api/v1/packs/${props.packId}/dashboards`, {
    name: name.value.trim(),
    audience: audience.value,
    from: from.value.startsWith("copy:") ? from.value.slice(5) : from.value,
  });
  saving.value = false;
  if (!res.ok) return void (problem.value = res.error.message);
  open.value = false;
  emit("made", res.data);
}
</script>

<template>
  <ModalDialog v-model="open" heading="New dashboard" width="480px">
    <form class="nd" @submit.prevent="make">
      <div class="fld">
        <label :for="`${id}-name`" class="lbl small">Name</label>
        <TextField :id="`${id}-name`" v-model="name" placeholder="Health, Models, Status…" :invalid="taken" />
        <p v-if="taken" class="error small" role="alert">This pack already has a dashboard called that.</p>
      </div>
      <div class="fld">
        <label :for="`${id}-aud`" class="lbl small">Who sees it</label>
        <SelectMenu :id="`${id}-aud`" v-model="audience" :options="audienceOptions" />
        <p class="muted small">{{ about }}.</p>
        <p v-if="closed.length" class="muted small">{{ closed.map((a) => audienceRefusal(a.value, can)).join(" ") }}</p>
      </div>
      <div class="fld">
        <label :for="`${id}-from`" class="lbl small">Start from</label>
        <SelectMenu :id="`${id}-from`" v-model="from" :options="fromOptions" />
      </div>
      <p v-if="problem" class="error small" role="alert">{{ problem }}</p>
    </form>
    <template #actions>
      <button type="button" class="btn" @click="open = false">Cancel</button>
      <button type="button" class="btn primary" :disabled="!ok || saving" @click="make">{{ saving ? "Making…" : "Make it" }}</button>
    </template>
  </ModalDialog>
</template>

<style scoped>
.nd {
  display: grid;
  gap: var(--space-4);
}
.fld {
  display: grid;
  gap: var(--space-1);
}
p {
  margin: 0;
}
</style>
