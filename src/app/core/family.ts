import { Service, computed, inject } from '@angular/core';
import { LocalRecords } from './local-records';
import { NAME_MAX_LENGTH, Person } from './models';
import { TodoStore } from './todo-store';

/** Someone just removed, and the todos that were theirs, to give back. */
export interface RemovedPerson {
  person: Person;
  todoIds: string[];
}

/** The people in the family that todos can be given to, by name, A to Z. */
@Service()
export class Family {
  private readonly records = inject(LocalRecords).collection<Person>('person');
  private readonly todos = inject(TodoStore);

  readonly people = computed(() =>
    [...this.records.items()].sort((a, b) => a.name.localeCompare(b.name)),
  );

  name(id: string | null): string | undefined {
    return id ? this.records.get(id)?.name : undefined;
  }

  add(name: string): Person | undefined {
    const trimmed = name.trim().slice(0, NAME_MAX_LENGTH);
    if (!trimmed) return undefined;
    const person = { id: crypto.randomUUID(), name: trimmed };
    this.records.put(person.id, person);
    return person;
  }

  rename(id: string, name: string): void {
    const person = this.records.get(id);
    const trimmed = name.trim().slice(0, NAME_MAX_LENGTH);
    if (!person || !trimmed || trimmed === person.name) return;
    this.records.put(id, { ...person, name: trimmed });
  }

  /** Removes them; their todos are then for anyone. */
  remove(id: string): RemovedPerson | undefined {
    const person = this.records.get(id);
    if (!person) return undefined;
    const todoIds = this.todos
      .todos()
      .filter((t) => t.assigneeId === id)
      .map((t) => t.id);
    this.todos.reassign(todoIds, { assigneeId: null });
    this.records.remove(id);
    return { person, todoIds };
  }

  restore({ person, todoIds }: RemovedPerson): void {
    this.records.put(person.id, person);
    this.todos.reassign(todoIds, { assigneeId: person.id });
  }
}
