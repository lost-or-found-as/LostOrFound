# T1.9EC: keeps the home screen quick action that started or woke the app until JavaScript asks.
Pod::Spec.new do |s|
  s.name           = 'LofLaunchAction'
  s.version        = '1.0.0'
  s.summary        = 'Keeps the home screen quick action until the app asks for it.'
  s.description    = 'Keeps the home screen quick action until the app asks for it.'
  s.license        = 'UNLICENSED'
  s.author         = 'Lost or Found AS'
  s.homepage       = 'https://lostorfound.app'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift}"
end
