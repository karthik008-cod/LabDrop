#include <stdio.h>
#define N 4

int arrival[N] = {0, 1, 2, 3};
int burst[N]   = {8, 4, 9, 5};

void report(const char *name, const int finish[]) {
    float totalWait = 0, totalTurn = 0;
    printf("\n%s\nProcess  Arrival  Burst  Finish  Turnaround  Waiting\n", name);
    for (int i = 0; i < N; i++) {
        int turnaround = finish[i] - arrival[i];
        int waiting = turnaround - burst[i];
        totalTurn += turnaround;
        totalWait += waiting;
        printf("P%d %12d %6d %7d %11d %8d\n", i + 1, arrival[i], burst[i],
               finish[i], turnaround, waiting);
    }
    printf("Average turnaround = %.2f, average waiting = %.2f\n",
           totalTurn / N, totalWait / N);
}

void fcfs(void) {
    int finish[N], time = 0;
    for (int i = 0; i < N; i++) {              /* already in arrival order */
        if (time < arrival[i]) time = arrival[i];
        time += burst[i];
        finish[i] = time;
    }
    report("FCFS", finish);
}

void sjf(void) {                               /* non-preemptive */
    int finish[N], done[N] = {0}, time = 0, completed = 0;
    while (completed < N) {
        int pick = -1;
        for (int i = 0; i < N; i++)
            if (!done[i] && arrival[i] <= time &&
                (pick == -1 || burst[i] < burst[pick])) pick = i;
        if (pick == -1) { time++; continue; }  /* CPU is idle */
        time += burst[pick];
        finish[pick] = time;
        done[pick] = 1;
        completed++;
    }
    report("SJF (non-preemptive)", finish);
}

void roundRobin(int quantum) {
    int finish[N], left[N], queue[100], front = 0, rear = 0;
    int time = 0, next = 0;
    for (int i = 0; i < N; i++) left[i] = burst[i];
    while (next < N && arrival[next] <= time) queue[rear++] = next++;

    printf("\nRound Robin order (quantum %d): ", quantum);
    while (front < rear || next < N) {
        if (front == rear) {                   /* CPU is idle */
            time = arrival[next];
            queue[rear++] = next++;
        }
        int p = queue[front++];
        int slice = left[p] < quantum ? left[p] : quantum;
        printf("P%d[%d-%d] ", p + 1, time, time + slice);
        time += slice;
        left[p] -= slice;
        while (next < N && arrival[next] <= time) queue[rear++] = next++;
        if (left[p] > 0) queue[rear++] = p;    /* back of the queue */
        else finish[p] = time;
    }
    report("\nRound Robin", finish);
}

int main(void) {
    fcfs();
    sjf();
    roundRobin(4);
    return 0;
}
