const programs = [
  { slug: "diploma-pastoral-theology", name: "Pastoral Theology", credentialLevel: "diploma", credentialName: "Diploma" },
  { slug: "diploma-prophetic-ministry", name: "Prophetic Ministry", credentialLevel: "diploma", credentialName: "Diploma" },
  { slug: "diploma-church-planting", name: "Church Planting", credentialLevel: "diploma", credentialName: "Diploma" },
  { slug: "bachelor-pastoral-theology", name: "Pastoral Theology", credentialLevel: "bachelor", credentialName: "Bachelor's Degree" },
  { slug: "bachelor-church-administration-and-management", name: "Church Administration and Management", credentialLevel: "bachelor", credentialName: "Bachelor's Degree" },
  { slug: "bachelor-church-planting-and-missions", name: "Church Planting and Missions", credentialLevel: "bachelor", credentialName: "Bachelor's Degree" },
  { slug: "bachelor-christian-ministry-and-leadership", name: "Christian Ministry and Leadership", credentialLevel: "bachelor", credentialName: "Bachelor's Degree" },
  { slug: "bachelor-prophetic-ministry", name: "Prophetic Ministry", credentialLevel: "bachelor", credentialName: "Bachelor's Degree" },
  { slug: "master-christian-ministry-and-leadership", name: "Christian Ministry and Leadership", credentialLevel: "master", credentialName: "Master's Degree" },
  { slug: "master-divinity-and-social-studies", name: "Divinity and Social Studies", credentialLevel: "master", credentialName: "Master's Degree" },
];

const programBySlug = new Map(programs.map((program) => [program.slug, program]));

module.exports = { programBySlug, programs };
