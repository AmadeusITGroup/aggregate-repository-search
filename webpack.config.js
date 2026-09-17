const path = require('path');

const TerserPlugin = require('terser-webpack-plugin');

module.exports = {
  entry: {
    background: './src/lib/background.ts',
  },
  output: {
    path: path.resolve(__dirname, 'bundles'),
    filename: '[name].js',
    libraryTarget: 'umd',
    library: 'aggregate-repository-search',
    umdNamedDefine: true,
  },
  resolve: {
    extensions: ['.ts', '.tsx', '.js'],
  },
  devtool: 'source-map',
  plugins: [new TerserPlugin()],
  mode: 'production',
  module: {
    rules: [
      {
        test: /\.ts$/,
        use: {
          loader: 'esbuild-loader',
          options: {
            target: 'es2022',
            tsconfigRaw: require('./tsconfig.webpack.json'),
          },
        },
        exclude: /node_modules/,
      },
    ],
  },
};
