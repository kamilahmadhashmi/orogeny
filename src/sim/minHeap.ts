/**
 * Compact binary min-heap keyed by floating-point priority.
 * Avoids object allocation overhead during river-network extraction.
 */
export class IndexedMinHeap {
  private priorities: number[] = [];
  private nodes: number[] = [];
  private parents: number[] = [];

  get size(): number {
    return this.nodes.length;
  }

  push(priority: number, node: number, parent: number): void {
    const idx = this.nodes.length;
    this.priorities.push(priority);
    this.nodes.push(node);
    this.parents.push(parent);
    this.siftUp(idx);
  }

  pop(): { priority: number; node: number; parent: number } | null {
    const n = this.nodes.length;
    if (n === 0) return null;

    const top = {
      priority: this.priorities[0],
      node: this.nodes[0],
      parent: this.parents[0],
    };

    const lastP = this.priorities.pop()!;
    const lastN = this.nodes.pop()!;
    const lastPar = this.parents.pop()!;

    if (n > 1) {
      this.priorities[0] = lastP;
      this.nodes[0] = lastN;
      this.parents[0] = lastPar;
      this.siftDown(0);
    }
    return top;
  }

  private siftUp(i: number): void {
    let idx = i;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (this.priorities[idx] >= this.priorities[parent]) break;
      this.swap(idx, parent);
      idx = parent;
    }
  }

  private siftDown(i: number): void {
    let idx = i;
    const n = this.nodes.length;
    while (true) {
      const left = idx * 2 + 1;
      const right = left + 1;
      let smallest = idx;
      if (left < n && this.priorities[left] < this.priorities[smallest]) {
        smallest = left;
      }
      if (right < n && this.priorities[right] < this.priorities[smallest]) {
        smallest = right;
      }
      if (smallest === idx) break;
      this.swap(idx, smallest);
      idx = smallest;
    }
  }

  private swap(a: number, b: number): void {
    const tp = this.priorities[a];
    this.priorities[a] = this.priorities[b];
    this.priorities[b] = tp;

    const tn = this.nodes[a];
    this.nodes[a] = this.nodes[b];
    this.nodes[b] = tn;

    const tpar = this.parents[a];
    this.parents[a] = this.parents[b];
    this.parents[b] = tpar;
  }
}
