SELECT d.dept_name,
       COUNT(*)       AS students,
       COUNT(s.marks) AS with_marks,
       AVG(s.marks)   AS average
FROM student s
JOIN department d ON s.dept_id = d.dept_id
GROUP BY d.dept_name
ORDER BY d.dept_name;
