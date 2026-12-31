SELECT dept_id, AVG(marks) AS average
FROM student
WHERE dept_id IS NOT NULL
GROUP BY dept_id
HAVING AVG(marks) > 70;
