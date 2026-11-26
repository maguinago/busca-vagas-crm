import crm from '../../launcher/nuvem/worker/index.mjs'

export default {
  fetch(request, env) {
    return crm.fetch(request, { ...env, CRM_CLOUD_ACCOUNTS: 'owner,candidate' })
  },
}
