import sys, os
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.lib.units import mm
OUT = sys.argv[1]
W, H = A4

def text_page(c, title, lines, font='Helvetica', size=11, lead=15):
    y = H - 25*mm
    c.setFont('Helvetica-Bold', 15); c.drawString(20*mm, y, title); y -= 12*mm
    c.setFont(font, size)
    for ln in lines:
        if y < 20*mm:
            c.showPage(); y = H - 20*mm; c.setFont(font, size)
        if ln.startswith('## '):
            c.setFont('Helvetica-Bold', 12); c.drawString(20*mm, y, ln[3:]); c.setFont(font, size); y -= lead + 3
        else:
            c.drawString(20*mm, y, ln); y -= lead
    c.showPage()

# 1) Theory notes
c = canvas.Canvas(os.path.join(OUT, 'os_notes_cpu_scheduling.pdf'), pagesize=A4)
text_page(c, 'Unit 2: CPU Scheduling (Operating Systems)', [
 '## 1. What is CPU scheduling?',
 'CPU scheduling decides which process in the ready queue gets the CPU next.',
 'Goals: maximise CPU utilisation and throughput, minimise waiting time and response time.',
 '## 2. Key terms',
 'Burst time: time a process needs on the CPU.  Arrival time: when it enters the ready queue.',
 'Turnaround time = Completion time - Arrival time.   Waiting time = Turnaround time - Burst time.',
 '## 3. First Come First Serve (FCFS)',
 'Non-preemptive. Processes run in the order they arrive. Simple, but suffers from the convoy effect.',
 '## 4. Shortest Job First (SJF)',
 'Picks the process with the smallest burst time. Gives minimum average waiting time.',
 'Problem: burst time must be known in advance; long jobs may starve.',
 '## 5. Round Robin (RR)',
 'Preemptive. Each process gets a fixed time quantum (e.g. 4 ms), then goes to the back of the queue.',
 'Small quantum = more context switches. Large quantum = behaves like FCFS.',
 '## 6. Worked example (FCFS)',
 'P1 burst 24, P2 burst 3, P3 burst 3 (all arrive at 0).',
 'Gantt chart: P1 0-24 | P2 24-27 | P3 27-30',
 'Waiting times: P1 = 0, P2 = 24, P3 = 27. Average waiting time = 17 ms.',
 'If order is P2, P3, P1 the average waiting time becomes 3 ms.',
 '## 7. Priority scheduling',
 'Each process has a priority; the highest priority runs first. Starvation is solved by ageing.',
])
c.save()

# 2) Lab manual experiment sheet (no code given)
c = canvas.Canvas(os.path.join(OUT, 'exp5_lab_manual_stack.pdf'), pagesize=A4)
text_page(c, 'Data Structures Lab - Experiment 5', [
 '## Title: Implementation of Stack using Array',
 '## Aim',
 'To implement a stack using an array in C with push, pop and display operations.',
 '## Problem statement',
 'Write a menu-driven C program with the following options:',
 '1. Push an element   2. Pop an element   3. Display the stack   4. Exit',
 'The stack size is 5. Show "Stack Overflow" when full and "Stack Underflow" when empty.',
 '## Theory (to be written by the student)',
 'Explain LIFO, top pointer, overflow and underflow conditions.',
 '## Sample input / output',
 'Push 10, Push 20, Display -> 20 10 ; Pop -> 20 removed',
 '## Viva questions',
 'What is LIFO? What is the time complexity of push and pop?',
])
c.save()

# 3) Two activity diagrams, one per page
def node(c, x, y, w, h, label, kind='action'):
    if kind == 'start':
        c.circle(x, y, 6, fill=1)
    elif kind == 'end':
        c.circle(x, y, 8, fill=0); c.circle(x, y, 5, fill=1)
    elif kind == 'decision':
        p = c.beginPath(); p.moveTo(x, y+14); p.lineTo(x+24, y); p.lineTo(x, y-14); p.lineTo(x-24, y); p.close(); c.drawPath(p)
        c.setFont('Helvetica', 8); c.drawCentredString(x, y-3, label)
    else:
        c.roundRect(x-w/2, y-h/2, w, h, 8); c.setFont('Helvetica', 9); c.drawCentredString(x, y-3, label)
def arrow(c, x1, y1, x2, y2, label=''):
    c.line(x1, y1, x2, y2)
    if label: c.setFont('Helvetica-Oblique', 8); c.drawString((x1+x2)/2+4, (y1+y2)/2, label)

c = canvas.Canvas(os.path.join(OUT, 'uml_activity_atm_library.pdf'), pagesize=A4)
cx = W/2
c.setFont('Helvetica-Bold', 14); c.drawCentredString(cx, H-25*mm, 'Activity Diagram 1: ATM Cash Withdrawal')
ys = [H-45*mm - i*22*mm for i in range(9)]
node(c, cx, ys[0], 0, 0, '', 'start'); arrow(c, cx, ys[0]-6, cx, ys[1]+10)
node(c, cx, ys[1], 120, 20, 'Insert Card'); arrow(c, cx, ys[1]-10, cx, ys[2]+10)
node(c, cx, ys[2], 120, 20, 'Enter PIN'); arrow(c, cx, ys[2]-10, cx, ys[3]+14)
node(c, cx, ys[3], 0, 0, 'PIN ok?', 'decision'); arrow(c, cx+24, ys[3], cx+120, ys[3], '[invalid]')
node(c, cx+170, ys[3], 100, 20, 'Show Error, Eject Card')
arrow(c, cx, ys[3]-14, cx, ys[4]+10, '[valid]')
node(c, cx, ys[4], 120, 20, 'Enter Amount'); arrow(c, cx, ys[4]-10, cx, ys[5]+14)
node(c, cx, ys[5], 0, 0, 'Balance?', 'decision'); arrow(c, cx+24, ys[5], cx+120, ys[5], '[insufficient]')
node(c, cx+170, ys[5], 100, 20, 'Show Low Balance')
arrow(c, cx, ys[5]-14, cx, ys[6]+10, '[sufficient]')
node(c, cx, ys[6], 120, 20, 'Dispense Cash'); arrow(c, cx, ys[6]-10, cx, ys[7]+10)
node(c, cx, ys[7], 120, 20, 'Print Receipt'); arrow(c, cx, ys[7]-10, cx, ys[8]+8)
node(c, cx, ys[8], 0, 0, '', 'end')
c.showPage()
c.setFont('Helvetica-Bold', 14); c.drawCentredString(cx, H-25*mm, 'Activity Diagram 2: Library Book Issue')
node(c, cx, ys[0], 0, 0, '', 'start'); arrow(c, cx, ys[0]-6, cx, ys[1]+10)
node(c, cx, ys[1], 130, 20, 'Scan Member ID'); arrow(c, cx, ys[1]-10, cx, ys[2]+10)
node(c, cx, ys[2], 130, 20, 'Search Book'); arrow(c, cx, ys[2]-10, cx, ys[3]+14)
node(c, cx, ys[3], 0, 0, 'Available?', 'decision'); arrow(c, cx+24, ys[3], cx+120, ys[3], '[no]')
node(c, cx+170, ys[3], 100, 20, 'Add to Waitlist')
arrow(c, cx, ys[3]-14, cx, ys[4]+10, '[yes]')
# fork bar
c.setLineWidth(4); c.line(cx-70, ys[4], cx+70, ys[4]); c.setLineWidth(1)
node(c, cx-60, ys[5], 100, 20, 'Update Record'); node(c, cx+60, ys[5], 100, 20, 'Set Due Date')
arrow(c, cx-60, ys[4], cx-60, ys[5]+10); arrow(c, cx+60, ys[4], cx+60, ys[5]+10)
c.setLineWidth(4); c.line(cx-70, ys[6], cx+70, ys[6]); c.setLineWidth(1)
arrow(c, cx-60, ys[5]-10, cx-60, ys[6]); arrow(c, cx+60, ys[5]-10, cx+60, ys[6])
arrow(c, cx, ys[6], cx, ys[7]+10)
node(c, cx, ys[7], 130, 20, 'Issue Book'); arrow(c, cx, ys[7]-10, cx, ys[8]+8)
node(c, cx, ys[8], 0, 0, '', 'end')
c.showPage(); c.save()

# 4) Java program listing
c = canvas.Canvas(os.path.join(OUT, 'java_bank_account.pdf'), pagesize=A4)
text_page(c, 'Program 7: Bank Account using Classes (Java)', [
 'class BankAccount {',
 '    private String name;',
 '    private double balance;',
 '    BankAccount(String name, double balance) { this.name = name; this.balance = balance; }',
 '    void deposit(double amt) { balance += amt; }',
 '    boolean withdraw(double amt) {',
 '        if (amt > balance) { System.out.println("Insufficient balance"); return false; }',
 '        balance -= amt; return true;',
 '    }',
 '    void show() { System.out.println(name + " : " + balance); }',
 '}',
 'public class Main {',
 '    public static void main(String[] args) {',
 '        BankAccount a = new BankAccount("Ravi", 1000);',
 '        a.deposit(500);',
 '        a.withdraw(2000);',
 '        a.withdraw(300);',
 '        a.show();',
 '    }',
 '}',
], font='Courier', size=10, lead=13)
c.save()

# 5) Scanned page (image only, no text layer)
from PIL import Image, ImageDraw, ImageFont
img = Image.new('RGB', (1240, 1754), 'white'); d = ImageDraw.Draw(img)
try: f = ImageFont.truetype('arial.ttf', 34); fb = ImageFont.truetype('arialbd.ttf', 44)
except Exception: f = fb = ImageFont.load_default()
y = 120
d.text((100, y), 'Computer Networks - OSI Model (class notes)', font=fb, fill='black'); y += 110
for ln in ['7. Application - HTTP, FTP, SMTP', '6. Presentation - encryption, compression', '5. Session - dialog control',
           '4. Transport - TCP / UDP, port numbers, segmentation', '3. Network - IP addressing, routing (routers)',
           '2. Data Link - MAC address, framing, switches', '1. Physical - bits, cables, hubs', '',
           'TCP is connection-oriented and reliable.', 'UDP is connectionless and faster (used for video, DNS).',
           'Mnemonic: All People Seem To Need Data Processing']:
    d.text((100, y), ln, font=f, fill='black'); y += 70
png = os.path.join(OUT, '_scan.png'); img.save(png)
c = canvas.Canvas(os.path.join(OUT, 'scanned_cn_osi_notes.pdf'), pagesize=A4)
c.drawImage(png, 0, 0, W, H); c.showPage(); c.save(); os.remove(png)
print('ok', sorted(os.listdir(OUT)))
