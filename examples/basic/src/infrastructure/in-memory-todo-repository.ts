import type { Todo } from '../domain/todo.js';

export class InMemoryTodoRepository {
  private readonly todos: Todo[] = [];

  all(): Todo[] {
    return this.todos;
  }
}
