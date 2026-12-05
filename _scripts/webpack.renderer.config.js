const path = require('path')
const { readFileSync, readdirSync } = require('fs')
const webpack = require('webpack')
const HtmlWebpackPlugin = require('html-webpack-plugin')
const { VueLoaderPlugin } = require('vue-loader')
const MiniCssExtractPlugin = require('mini-css-extract-plugin')
const MinimizerPlugin = require('minimizer-webpack-plugin')
const ProcessLocalesPlugin = require('./ProcessLocalesPlugin')
const {
  SHAKA_LOCALE_MAPPINGS,
  SHAKA_LOCALES_PREBUNDLED,
  SHAKA_LOCALES_TO_BE_BUNDLED
} = require('./getShakaLocales')
const { sigFrameTemplateParameters } = require('./sigFrameConfig')
const { getBuildStamp } = require('./getBuildStamp')

const isDevMode = process.env.NODE_ENV === 'development'

const { version: appVersion } = JSON.parse(readFileSync(path.join(__dirname, '../package.json')))
const buildStamp = getBuildStamp(appVersion)

const processLocalesPlugin = new ProcessLocalesPlugin({
  compress: !isDevMode,
  hotReload: isDevMode,
  inputDir: path.join(__dirname, '../static/locales'),
  outputDir: 'static/locales',
})

/** @type {import('webpack').Configuration} */
const config = {
  name: 'renderer',
  mode: process.env.NODE_ENV,
  devtool: isDevMode ? 'eval-cheap-module-source-map' : false,
  entry: {
    renderer: path.join(__dirname, '../src/renderer/main.js'),
  },
  infrastructureLogging: {
    // Only warnings and errors
    // level: 'none' disable logging
    // Please read https://webpack.js.org/configuration/other-options/#infrastructurelogginglevel
    level: isDevMode ? 'info' : 'none'
  },
  output: {
    scriptType: 'text/javascript',
    path: path.join(__dirname, '../dist'),
    filename: '[name].js',
    // Don't need to copy them in dev mode,
    // as we configure WebpackDevServer to serve them
    copy: isDevMode
      ? undefined
      : [
          {
            context: path.dirname(require.resolve('shaka-player/ui/locales/en.json')),
            from: `{${SHAKA_LOCALES_TO_BE_BUNDLED.join(',')}}.json`,
            to: 'static/shaka-player-locales',
            transform: (input) => {
              return JSON.stringify(JSON.parse(input.toString('utf-8')))
            }
          }
        ]
  },
  module: {
    rules: [
      {
        test: /\.vue$/,
        loader: 'vue-loader',
        options: {
          compilerOptions: {
            isCustomElement: (tag) => tag === 'swiper-container' || tag === 'swiper-slide'
          }
        }
      },
      {
        test: /\.scss$/,
        use: [
          {
            loader: MiniCssExtractPlugin.loader,
          },
          {
            loader: 'css-loader',
            options: {
              esModule: false
            }
          },
          {
            loader: 'sass-loader',
            options: {
              implementation: require('sass')
            }
          },
        ],
      },
      {
        test: /\.css$/,
        oneOf: [
          {
            test: /[/\\]swiper[/\\]/,
            type: 'asset/resource',
            generator: {
              filename: 'swiper-[name].[contenthash][ext]'
            }
          },
          {
            use: [
              {
                loader: MiniCssExtractPlugin.loader
              },
              {
                loader: 'css-loader',
                options: {
                  esModule: false
                }
              }
            ],
            rules: [
              {
                resource: require.resolve('shaka-player/dist/controls.css'),
                use: path.join(__dirname, 'patch-shaka-player-loader.js')
              }
            ],
          },
        ]
      },
      {
        test: /\.(png|jpe?g|gif|tif?f|bmp|webp|svg)(\?.*)?$/,
        type: 'asset/resource',
        generator: {
          filename: 'imgs/[name][ext]'
        }
      },
      {
        test: /\.(woff2?|eot|ttf|otf)(\?.*)?$/,
        type: 'asset/resource',
        generator: {
          filename: 'fonts/[name][ext]'
        }
      },
    ],
    generator: {
      json: {
        JSONParse: false
      }
    }
  },
  // webpack defaults to only optimising the production builds, so having this here is fine
  optimization: {
    minimizer: [
      new MinimizerPlugin({
        test: /\.(?:cs|j)s(\?.*)?$/i,
        minify: [
          {
            implementation: MinimizerPlugin.cssnanoMinify
          },
          {
            implementation: MinimizerPlugin.terserMinify,
            options: {
              compress: {
                // webpack sets passes to 2 in its default minimizer config too
                passes: 2
              }
            }
          }
        ]
      })
    ]
  },
  node: {
    __dirname: false,
    __filename: false
  },
  plugins: [
    processLocalesPlugin,
    new webpack.DefinePlugin({
      'process.platform': `'${process.platform}'`,
      'process.env.IS_ELECTRON': true,
      'process.env.IS_ELECTRON_MAIN': false,
      'process.env.SUPPORTS_LOCAL_API': true,
      __VUE_OPTIONS_API__: 'true',
      __VUE_PROD_DEVTOOLS__: 'false',
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
      __VUE_I18N_LEGACY_API__: 'false',
      __VUE_I18N_FULL_INSTALL__: 'false',
      __INTLIFY_PROD_DEVTOOLS__: 'false',
      'process.env.LOCALE_NAMES': JSON.stringify(processLocalesPlugin.localeNames),
      'process.env.GEOLOCATION_NAMES': JSON.stringify(readdirSync(path.join(__dirname, '..', 'static', 'geolocations')).map(filename => filename.replace('.json', ''))),
      'process.env.SHAKA_LOCALE_MAPPINGS': JSON.stringify(SHAKA_LOCALE_MAPPINGS),
      'process.env.SHAKA_LOCALES_PREBUNDLED': JSON.stringify(SHAKA_LOCALES_PREBUNDLED),
      // The renderer has no runtime process.env, so opt-in subscription
      // tracing has to be baked in at build time. Set on the launch command.
      'process.env.FT_SUBS_TRACE': JSON.stringify(process.env.FT_SUBS_TRACE ?? ''),
      'process.env.FT_SUBS_FAIL': JSON.stringify(process.env.FT_SUBS_FAIL ?? ''),
      'process.env.FT_WATCH_TRACE': JSON.stringify(process.env.FT_WATCH_TRACE ?? ''),
      'process.env.FT_AUTODRIVE': JSON.stringify(process.env.FT_AUTODRIVE ?? ''),
      // Holds the Later scheduler's first check back this many seconds, so
      // that an armed stream already live can be made to fire while a video
      // plays, to test the notice on the player
      'process.env.FT_LATER_FIRST_CHECK_S': JSON.stringify(process.env.FT_LATER_FIRST_CHECK_S ?? ''),
      // How many subscription requests may be in flight at once. Overrides the
      // measured default, so the cap can be re-derived against a real
      // subscription list without a rebuild of the constant.
      'process.env.FT_SUBS_BUDGET': JSON.stringify(process.env.FT_SUBS_BUDGET ?? ''),
      // Simulates YouTube distrusting our PO token, so the SABR recovery
      // ladder can be exercised without waiting for the real thing
      'process.env.FT_SABR_WALL': JSON.stringify(process.env.FT_SABR_WALL ?? ''),
      // Caps the Communities crawl's requests in a development run, so that
      // trying it out does not ask YouTube about thousands of videos. Never
      // baked into any other build (helpers/communities/crawlLimit.js)
      'process.env.FT_COMMUNITIES_CRAWL_LIMIT': JSON.stringify(isDevMode ? (process.env.FT_COMMUNITIES_CRAWL_LIMIT ?? '') : ''),
      // Slows that crawl to one request at a time, this many ms apart, in a
      // development run only, likewise
      'process.env.FT_COMMUNITIES_CRAWL_DELAY_MS': JSON.stringify(isDevMode ? (process.env.FT_COMMUNITIES_CRAWL_DELAY_MS ?? '') : ''),
      // Which build this is. Baked in because it can only be known here.
      'process.env.BUILD_STAMP': JSON.stringify(buildStamp),
      // The release this build is, as its tag (v0.1.214), set by the build
      // workflow on main; empty for any other build, which has no release page
      'process.env.RELEASE_TAG': JSON.stringify(process.env.FJERNSYN_RELEASE_TAG ?? '')
    }),
    new HtmlWebpackPlugin({
      filename: 'index.html',
      template: path.resolve(__dirname, '../src/index.ejs'),
      templateParameters: sigFrameTemplateParameters
    }),
    new VueLoaderPlugin(),
    new MiniCssExtractPlugin({
      filename: isDevMode ? '[name].css' : '[name].[contenthash].css',
      chunkFilename: isDevMode ? '[id].css' : '[id].[contenthash].css',
    }),
  ],
  resolve: {
    alias: {
      DB_HANDLERS_ELECTRON_RENDERER_OR_WEB$: path.resolve(__dirname, '../src/datastores/handlers/electron.js'),

      'youtubei.js$': 'youtubei.js/web',

      // change to "shaka-player.ui-es2021.debug.js" to get debug logs (update jsconfig to get updated types)
      'shaka-player$': 'shaka-player/dist/shaka-player.ui-es2021.js',

      // Make @fortawesome/vue-fontawesome use the trimmed down API instead of the original @fortawesome/fontawesome-svg-core
      '@fortawesome/fontawesome-svg-core$': path.resolve(__dirname, '../src/renderer/fontawesome-minimal.js'),

      // Fix dompurify not being tree-shaking friendly
      dompurify$: path.resolve(__dirname, '_undefinedDefaultExport.mjs')
    },
    extensions: ['.js', '.vue']
  },
  target: 'web',
}

module.exports = config
