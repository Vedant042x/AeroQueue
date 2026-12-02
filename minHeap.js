/**
 * MinHeap Priority Queue implementation from scratch using an array-based binary heap.
 * Lower priorityScore = higher priority (emergencies always take highest priority).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AirportMinHeap = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  function computePriorityScore(fuel, status) {
    const clampedFuel = Math.max(0, Math.min(100, Math.round(fuel)));
    if (status === 'EMERGENCY') {
      return clampedFuel - 1000;
    }
    return clampedFuel;
  }

  function resolvePlaneStatus(fuel, requestedStatus = 'NORMAL') {
    if (requestedStatus === 'EMERGENCY') {
      return 'EMERGENCY';
    }
    return fuel <= 30 ? 'LOW_FUEL' : 'NORMAL';
  }

  class MinHeap {
    /**
     * @param {(entry: { op: string, flightId: string, detail: string, heapSize: number, affectedIndex?: number }) => void} [onLog]
     */
    constructor(onLog = null) {
      this.heap = [];
      this.onLog = onLog;
    }

    size() {
      return this.heap.length;
    }

    isEmpty() {
      return this.heap.length === 0;
    }

    peek() {
      return this.heap.length > 0 ? this.heap[0] : null;
    }

    /**
     * Returns a shallow copy of the underlying binary heap array (indices 0..n-1).
     */
    toArray() {
      return this.heap.slice();
    }

    findIndexById(flightId) {
      for (let i = 0; i < this.heap.length; i++) {
        if (this.heap[i].id === flightId) {
          return i;
        }
      }
      return -1;
    }

    findById(flightId) {
      const idx = this.findIndexById(flightId);
      return idx === -1 ? null : this.heap[idx];
    }

    /**
     * Compares two plane entries: lower priorityScore comes first.
     * Deterministic tie-breaker: lower fuel, then earlier insertion order, then alphabetical id.
     */
    _compare(a, b) {
      if (a.priorityScore !== b.priorityScore) {
        return a.priorityScore - b.priorityScore;
      }
      if (a.fuel !== b.fuel) {
        return a.fuel - b.fuel;
      }
      const seqA = a._seq ?? 0;
      const seqB = b._seq ?? 0;
      if (seqA !== seqB) {
        return seqA - seqB;
      }
      return a.id.localeCompare(b.id);
    }

    _swap(i, j) {
      const temp = this.heap[i];
      this.heap[i] = this.heap[j];
      this.heap[j] = temp;
    }

    _emitLog(op, flightId, detail, extra = {}) {
      if (typeof this.onLog === 'function') {
        this.onLog({
          op,
          flightId,
          detail,
          heapSize: this.heap.length,
          timestamp: new Date().toLocaleTimeString([], {
            hour12: false,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
          ...extra,
        });
      }
    }

    /**
     * Restores min-heap property upward from index.
     * Returns final index after bubbling up.
     */
    bubbleUp(index) {
      let idx = index;
      while (idx > 0) {
        const parentIdx = Math.floor((idx - 1) / 2);
        if (this._compare(this.heap[idx], this.heap[parentIdx]) < 0) {
          this._swap(idx, parentIdx);
          idx = parentIdx;
        } else {
          break;
        }
      }
      return idx;
    }

    /**
     * Restores min-heap property downward from index.
     * Returns final index after bubbling down.
     */
    bubbleDown(index) {
      let idx = index;
      const length = this.heap.length;

      while (true) {
        const leftIdx = 2 * idx + 1;
        const rightIdx = 2 * idx + 2;
        let smallestIdx = idx;

        if (leftIdx < length && this._compare(this.heap[leftIdx], this.heap[smallestIdx]) < 0) {
          smallestIdx = leftIdx;
        }
        if (rightIdx < length && this._compare(this.heap[rightIdx], this.heap[smallestIdx]) < 0) {
          smallestIdx = rightIdx;
        }

        if (smallestIdx !== idx) {
          this._swap(idx, smallestIdx);
          idx = smallestIdx;
        } else {
          break;
        }
      }
      return idx;
    }

    /**
     * Inserts a plane object into the Min-Heap.
     */
    insert(plane, { silent = false, logDetail = null } = {}) {
      const status = resolvePlaneStatus(plane.fuel, plane.status);
      const entry = {
        ...plane,
        status,
        priorityScore: computePriorityScore(plane.fuel, status),
      };
      this.heap.push(entry);
      const finalIdx = this.bubbleUp(this.heap.length - 1);

      if (!silent) {
        const detail =
          logDetail ||
          `${entry.id} (${entry.status}, Fuel ${entry.fuel}%, Key ${entry.priorityScore}) inserted at index ${finalIdx}`;
        this._emitLog('INSERT', entry.id, detail, { affectedIndex: finalIdx });
      }
      return entry;
    }

    /**
     * Removes and returns the minimum-priorityScore plane (root node).
     */
    extractMin({ silent = false, logDetail = null } = {}) {
      if (this.heap.length === 0) {
        return null;
      }
      const minPlane = this.heap[0];
      const lastPlane = this.heap.pop();

      if (this.heap.length > 0) {
        this.heap[0] = lastPlane;
        this.bubbleDown(0);
      }

      if (!silent) {
        const detail =
          logDetail ||
          `${minPlane.id} landed safely (${minPlane.status}, Fuel ${minPlane.fuel}%)`;
        this._emitLog('EXTRACT-MIN', minPlane.id, detail, { affectedIndex: 0 });
      }

      return minPlane;
    }

    /**
     * Updates an existing plane's fuel and/or status by Flight ID and re-heapifies.
     * Returns { plane, oldIndex, newIndex } or null if not found.
     */
    update(flightId, updates = {}, { silent = false, logDetail = null } = {}) {
      const idx = this.findIndexById(flightId);
      if (idx === -1) {
        return null;
      }

      const plane = this.heap[idx];
      const oldScore = plane.priorityScore;
      const oldStatus = plane.status;
      const oldFuel = plane.fuel;

      const nextFuel =
        typeof updates.fuel === 'number'
          ? Math.max(0, Math.min(100, Math.round(updates.fuel)))
          : plane.fuel;
      const requestedStatus = updates.status !== undefined ? updates.status : plane.status;
      const nextStatus = resolvePlaneStatus(nextFuel, requestedStatus);
      const nextScore = computePriorityScore(nextFuel, nextStatus);

      plane.fuel = nextFuel;
      plane.status = nextStatus;
      plane.priorityScore = nextScore;
      if (updates.airline !== undefined) {
        plane.airline = updates.airline;
      }

      let newIdx = this.bubbleUp(idx);
      if (newIdx === idx) {
        newIdx = this.bubbleDown(idx);
      }

      if (!silent) {
        const detail =
          logDetail ||
          `${plane.id}: Fuel ${oldFuel}%→${nextFuel}%, Status ${oldStatus}→${nextStatus} (Key ${oldScore}→${nextScore}, idx ${idx}→${newIdx})`;
        this._emitLog('UPDATE', plane.id, detail, { affectedIndex: newIdx });
      }

      return { plane, oldIndex: idx, newIndex: newIdx };
    }

    /**
     * Deletes an arbitrary plane by Flight ID and restores heap property.
     */
    delete(flightId, { silent = false, logDetail = null } = {}) {
      const idx = this.findIndexById(flightId);
      if (idx === -1) {
        return null;
      }

      const removed = this.heap[idx];
      const last = this.heap.pop();

      if (idx < this.heap.length) {
        this.heap[idx] = last;
        const movedUp = this.bubbleUp(idx);
        if (movedUp === idx) {
          this.bubbleDown(idx);
        }
      }

      if (!silent) {
        const detail =
          logDetail ||
          `${removed.id} removed/diverted (${removed.status}, Fuel ${removed.fuel}%)`;
        this._emitLog('DELETE', removed.id, detail, { affectedIndex: idx });
      }

      return removed;
    }

    /**
     * Returns all planes in priority order by cloning the heap and repeatedly calling extractMin()
     * (strictly avoids Array.prototype.sort).
     */
    getOrderedPlanes() {
      const clone = new MinHeap();
      clone.heap = this.heap.map((item) => ({ ...item }));
      const ordered = [];
      while (!clone.isEmpty()) {
        ordered.push(clone.extractMin({ silent: true }));
      }
      return ordered;
    }

    /**
     * Verifies the binary min-heap invariant across the entire internal array.
     */
    isValidHeap() {
      for (let i = 0; i < this.heap.length; i++) {
        const left = 2 * i + 1;
        const right = 2 * i + 2;
        if (left < this.heap.length && this._compare(this.heap[i], this.heap[left]) > 0) {
          return false;
        }
        if (right < this.heap.length && this._compare(this.heap[i], this.heap[right]) > 0) {
          return false;
        }
      }
      return true;
    }
  }

  return {
    MinHeap,
    computePriorityScore,
    resolvePlaneStatus,
  };
});

