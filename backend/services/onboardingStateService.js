const parseJson = (value) => {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return {};
  }
};

const isTrue = (value) => value === true || Number(value) === 1;
const hasText = (value) => Boolean(String(value || '').trim());
const parseList = (value) => {
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};
const hasAtLeastTwoSkills = (value) => parseList(value).filter((skill) => (
  hasText(typeof skill === 'string' ? skill : skill?.skill_name || skill?.name)
)).length >= 2;
const hasSubSectors = (value) => parseList(value).some((item) => (
  hasText(typeof item === 'string' ? item : item?.name || item?.label)
));

async function getOnboardingState(dbClient, userId) {
  const [userRows] = await dbClient.execute(
    `SELECT id, email, role, is_verified, is_active, full_name, phone, auth_provider,
            avatar_url, profile_picture_url, onboarding_completed, onboarding_step, cv_status
     FROM users WHERE id = ? LIMIT 1`,
    [userId],
  );
  const user = userRows[0];
  if (!user) return null;

  const [seekerRows] = await dbClient.execute(
    `SELECT headline, job_category, experience_level, preferred_work_mode, work_setup,
            job_type, preferred_job_type, skills, location, city, cv_url, cv_status,
            cv_skipped, onboarding_step, onboarding_step_completed,
            profile_completed, is_profile_complete, profile_completion_percentage,
            parsed_json_payload, job_preferences
     FROM job_seeker_profiles WHERE user_id = ? LIMIT 1`,
    [userId],
  );
  const [companyRows] = await dbClient.execute(
    `SELECT company_name, representative_name, phone, company_size, industry, location,
            onboarding_completed
     FROM company_profiles WHERE employer_id = ? LIMIT 1`,
    [userId],
  );
  const [cvRows] = await dbClient.execute(
    'SELECT id FROM cvs WHERE user_id = ? AND is_active = TRUE LIMIT 1',
    [userId],
  );

  const email = String(user.email || '').trim().toLowerCase();
  const rawRole = String(user.role || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const role = ['tekebaaweke32@gmail.com', 'yabsirademeke07@gmail.com'].includes(email)
    ? 'admin'
    : rawRole === 'superadmin' ? 'super_admin' : rawRole;
  const isAdmin = ['admin', 'super_admin'].includes(role);
  const isEmployer = ['employer', 'company', 'recruiter'].includes(role);
  const isSeeker = ['job_seeker', 'seeker', 'jobseeker', 'user', 'employee'].includes(role);
  const seeker = seekerRows[0];
  const company = companyRows[0];
  const roleSelected = isAdmin
    || isEmployer
    || Boolean(isSeeker && (
      seeker
      || role !== 'job_seeker'
      || (user.onboarding_step && user.onboarding_step !== 'role_selection')
      || ['uploaded', 'skipped'].includes(user.cv_status)
      || cvRows.length
    ));
  const verified = isTrue(user.is_verified);
  const cvSkipped = isTrue(seeker?.cv_skipped) || seeker?.cv_status === 'skipped';
  const cvCompleted = Boolean(cvRows.length) || cvSkipped;
  const parsedProfile = parseJson(seeker?.parsed_json_payload);
  const jobPreferences = parseJson(seeker?.job_preferences);
  const subSectors = parsedProfile.subSectors || parsedProfile.sub_sectors
    || jobPreferences.subSectors || jobPreferences.sub_sectors;
  const seekerProfileFieldsComplete = Boolean(
    hasText(user.full_name)
    && hasText(user.phone)
    && hasText(seeker?.headline)
    && hasText(seeker?.city || seeker?.location)
    && hasText(seeker?.job_category)
    && hasText(seeker?.experience_level)
    && hasText(seeker?.preferred_work_mode || seeker?.work_setup)
    && hasText(seeker?.job_type || seeker?.preferred_job_type)
    && hasAtLeastTwoSkills(seeker?.skills)
    && hasSubSectors(subSectors),
  );
  const seekerProfileCompleted = Boolean(
    seeker
    && isTrue(seeker.profile_completed)
    && isTrue(seeker.is_profile_complete)
    && Number(seeker.profile_completion_percentage) >= 100
    && seeker.onboarding_step_completed === 'completed'
    && seekerProfileFieldsComplete,
  );
  const employerProfileCompleted = Boolean(
    company
    && isTrue(company.onboarding_completed)
    && hasText(company.company_name)
    && hasText(company.representative_name)
    && hasText(company.phone)
    && hasText(company.company_size)
    && hasText(company.industry)
    && hasText(company.location),
  );
  const isComplete = isAdmin || (verified && roleSelected && (
    (isSeeker && cvCompleted && seekerProfileCompleted)
      || (isEmployer && employerProfileCompleted)
  ));

  let step = 'completed';
  let route = '/';
  let dashboardRoute = '/';
  if (isAdmin) {
    route = '/admin/dashboard';
    dashboardRoute = route;
  } else if (!verified) {
    step = 'email_verification';
    route = '/verify-otp';
  } else if (!roleSelected) {
    step = 'role_selection';
    route = '/select-role';
  } else if (isEmployer) {
    dashboardRoute = '/employer/dashboard';
    if (!employerProfileCompleted) {
      step = 'company_profile';
      route = '/employer/onboarding';
    } else {
      route = dashboardRoute;
    }
  } else if (isSeeker) {
    dashboardRoute = '/seeker/dashboard';
    if (!cvCompleted) {
      step = 'cv_upload';
      route = '/seeker/cv-upload';
    } else if (!seekerProfileCompleted) {
      step = 'personal_info';
      route = '/seeker/personal-info';
    } else {
      route = dashboardRoute;
    }
  } else {
    step = 'role_selection';
    route = '/select-role';
  }

  const databaseStep = step === 'completed'
    ? (isEmployer ? 'company_profile' : 'personal_info')
    : step === 'email_verification' ? 'role_selection' : step;

  return {
    isComplete,
    isVerified: verified,
    role,
    roleSelected,
    step,
    databaseStep,
    route,
    dashboardRoute,
    cvCompleted,
    cvSkipped,
    profileCompleted: isAdmin || (isSeeker ? seekerProfileCompleted : employerProfileCompleted),
    onboardingCompleted: isComplete,
  };
}

module.exports = { getOnboardingState };
