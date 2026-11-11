/**
 * `AgenticTaskRegistry` -- maps a config-object task key (e.g.
 * "step_iterator") to its `AgenticTaskAdapter` subclass. This is the
 * single seam a new agentic task must be registered through; see
 * `automation/lib/orchestrator/agentic_task_adapter.js`'s header comment
 * and `automation/README.md`'s "extending the orchestrator to a new
 * agentic task" walkthrough for the full procedure.
 */
export class AgenticTaskRegistry {
  constructor() {
    this.adapters = new Map();
  }

  /** @param {typeof import('./agentic_task_adapter.js').AgenticTaskAdapter} AdapterClass */
  register(AdapterClass) {
    const name = AdapterClass.taskName();
    if (this.adapters.has(name)) {
      throw new Error(`AgenticTaskRegistry: "${name}" is already registered.`);
    }
    this.adapters.set(name, AdapterClass);
    return this;
  }

  has(name) {
    return this.adapters.has(name);
  }

  names() {
    return [...this.adapters.keys()];
  }

  /**
   * @param {string} name
   * @param {object} taskConfig
   * @param {string} root
   * @returns {import('./agentic_task_adapter.js').AgenticTaskAdapter}
   */
  create(name, taskConfig, root) {
    const AdapterClass = this.adapters.get(name);
    if (!AdapterClass) {
      throw new Error(`AgenticTaskRegistry: no adapter registered for "${name}". Registered: ${this.names().join(', ') || '(none)'}.`);
    }
    return new AdapterClass(taskConfig, root);
  }
}
