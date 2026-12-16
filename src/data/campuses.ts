import type { Campus } from '@/types/marketplace'

export const CAMPUSES: Campus[] = [
  {
    id: 'jssateb',
    shortName: 'JSSATEB',
    name: 'JSS Academy of Technical Education, Bengaluru',
    city: 'Bengaluru',
    domain: 'jssateb.ac.in',
    active: true,
  },
  {
    id: 'rvce',
    shortName: 'RVCE (Soon)',
    name: 'RV College of Engineering',
    city: 'Bengaluru',
    domain: 'rvce.edu.in',
    active: false,
  },
  {
    id: 'bmsce',
    shortName: 'BMSCE (Soon)',
    name: 'BMS College of Engineering',
    city: 'Bengaluru',
    domain: 'bmsce.ac.in',
    active: false,
  },
  {
    id: 'pesu',
    shortName: 'PESU (Soon)',
    name: 'PES University',
    city: 'Bengaluru',
    domain: 'pes.edu',
    active: false,
  },
]

export const DEPARTMENTS = [
  { value: 'CSE', label: 'Computer Science & Engineering (CSE)' },
  { value: 'ISE', label: 'Information Science & Engineering (ISE)' },
  { value: 'AIML', label: 'Artificial Intelligence & ML (AIML)' },
  { value: 'ECE', label: 'Electronics & Communication (ECE)' },
  { value: 'MECH', label: 'Mechanical Engineering (MECH)' },
  { value: 'CIVIL', label: 'Civil Engineering (CIVIL)' },
  { value: 'IEM', label: 'Industrial Engineering & Mgmt (IEM)' },
  { value: 'MBA', label: 'MBA' },
  { value: 'MCA', label: 'MCA' },
]

export const SEMESTERS = Array.from({ length: 8 }, (_, index) => {
  const sem = index + 1
  const suffix = sem === 1 ? 'st' : sem === 2 ? 'nd' : sem === 3 ? 'rd' : 'th'
  return {
    value: String(sem),
    label: `${sem}${suffix} Semester`,
  }
})
