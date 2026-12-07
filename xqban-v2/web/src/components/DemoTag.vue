<script setup lang="ts">
defineProps<{ source: 'mock' | 'manual' | 'official'; verified?: boolean }>();
</script>

<template>
  <span v-if="source === 'mock'" class="tag mock">模拟业务结果</span>
  <span v-else-if="source === 'manual' && verified" class="tag ok">人工登记 · 凭据已核验</span>
  <span v-else-if="source === 'manual'" class="tag warn">人工登记 · 凭据待核验</span>
  <span v-else class="tag ok">官方接口回执</span>
</template>

<style scoped>
.tag { font-size: 12px; padding: 2px 8px; border-radius: 999px; }
.mock { background: #fff7ea; color: #a9620d; border: 1px dashed #f1c68a; }
.ok { background: #eaf7ef; color: #0a7539; }
.warn { background: #fff7ea; color: #c2703d; }
</style>
