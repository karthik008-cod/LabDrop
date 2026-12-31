#include <stdio.h>
#include <stdlib.h>

struct Node {
    int data;
    struct Node *next;
};

struct Node *createNode(int value) {
    struct Node *n = malloc(sizeof *n);
    if (n == NULL) { printf("Out of memory\n"); exit(1); }
    n->data = value;
    n->next = NULL;
    return n;
}

void insertFront(struct Node **head, int value) {
    struct Node *n = createNode(value);
    n->next = *head;
    *head = n;
}

void insertEnd(struct Node **head, int value) {
    struct Node *n = createNode(value);
    if (*head == NULL) { *head = n; return; }
    struct Node *cur = *head;
    while (cur->next != NULL) cur = cur->next;
    cur->next = n;
}

/* Returns 1 if the value was found and deleted. */
int deleteValue(struct Node **head, int value) {
    struct Node *cur = *head, *prev = NULL;
    while (cur != NULL && cur->data != value) {
        prev = cur;
        cur = cur->next;
    }
    if (cur == NULL) return 0;
    if (prev == NULL) *head = cur->next;   /* deleting the first node */
    else prev->next = cur->next;
    free(cur);
    return 1;
}

void reverseList(struct Node **head) {
    struct Node *prev = NULL, *cur = *head;
    while (cur != NULL) {
        struct Node *next = cur->next;
        cur->next = prev;
        prev = cur;
        cur = next;
    }
    *head = prev;
}

void display(const char *label, struct Node *head) {
    printf("%-22s: ", label);
    for (; head != NULL; head = head->next) printf("%d -> ", head->data);
    printf("NULL\n");
}

void freeList(struct Node **head) {
    while (*head != NULL) {
        struct Node *next = (*head)->next;
        free(*head);
        *head = next;
    }
}

int main(void) {
    struct Node *head = NULL;
    display("Empty list", head);

    insertEnd(&head, 20);
    insertEnd(&head, 30);
    insertFront(&head, 10);
    insertEnd(&head, 40);
    display("After four insertions", head);

    deleteValue(&head, 10);
    display("Delete first (10)", head);
    deleteValue(&head, 30);
    display("Delete middle (30)", head);
    printf("%-22s: %s\n", "Delete missing (99)",
           deleteValue(&head, 99) ? "deleted" : "value not found");

    insertEnd(&head, 50);
    display("Insert 50 at end", head);
    reverseList(&head);
    display("Reversed", head);

    freeList(&head);
    display("After freeing", head);
    return 0;
}
